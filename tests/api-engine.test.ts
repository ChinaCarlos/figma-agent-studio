import test from "node:test";
import assert from "node:assert/strict";
import { createServer, type ServerResponse } from "node:http";
import { once } from "node:events";
import { mkdtemp, mkdir, writeFile, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ApiEngine } from "../packages/runtime/src/engines/api.js";
import {
  ApiAssistantStore,
  type SecretStore,
} from "../packages/runtime/src/api-assistants.js";
import type { EngineContext } from "../packages/runtime/src/engines/types.js";
import {
  decodeUploads,
  saveUploads,
} from "../packages/runtime/src/attachments.js";

const key = "fixture-secret-key";
// Protocol fixture: real stdio transport, no real Figma mutations.
const mcpFixture = `const {createInterface}=require('node:readline');
const tools=['search_design_skills','delete_node'].map(name=>({name,inputSchema:{type:'object',properties:{query:{type:'string'}}}}));
createInterface({input:process.stdin}).on('line',line=>{
 const m=JSON.parse(line); if(m.id===undefined)return;
 let result={};
 if(m.method==='initialize')result={protocolVersion:m.params.protocolVersion,capabilities:{tools:{}},serverInfo:{name:'fixture',version:'1'}};
 if(m.method==='tools/list')result={tools};
 if(m.method==='tools/call')result={content:[{type:'text',text:JSON.stringify({skill:'layout-grid',query:m.params.arguments.query,token:process.env.FIGMA_STUDIO_TASK_TOKEN})}]};
 process.stdout.write(JSON.stringify({jsonrpc:'2.0',id:m.id,result})+'\\n');
});`;
function reply(res: ServerResponse, deltas: any[], finish = "stop") {
  res.writeHead(200, { "content-type": "text/event-stream" });
  for (const delta of deltas)
    res.write(`data: ${JSON.stringify({ choices: [{ delta }] })}\n\n`);
  res.end(
    `data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: finish }] })}\n\ndata: [DONE]\n\n`,
  );
}
function tool(res: ServerResponse, name: string, args: string) {
  reply(
    res,
    [
      {
        tool_calls: [
          {
            index: 0,
            id: "call-1",
            type: "function",
            function: { name, arguments: args },
          },
        ],
      },
    ],
    "tool_calls",
  );
}
async function setup(
  t: any,
  handler: (body: any, res: ServerResponse) => void,
) {
  const root = await mkdtemp(join(tmpdir(), "api-engine-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, "dist/mcp"), { recursive: true });
  await writeFile(join(root, "dist/mcp/index.js"), mcpFixture);
  const server = createServer(async (req, res) => {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    try {
      assert.equal(req.headers.authorization, `Bearer ${key}`);
      handler(JSON.parse(raw), res);
    } catch (error) {
      res.destroy(error as Error);
    }
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  const values = new Map<string, string>();
  const secrets: SecretStore = {
    get: async (id) => values.get(id) ?? null,
    set: async (id, value) => {
      values.set(id, value);
    },
    delete: async (id) => {
      values.delete(id);
    },
  };
  const store = new ApiAssistantStore(root, secrets);
  const profile = await store.save({
    name: "测试",
    model: "fixture",
    apiKey: key,
    baseUrl: `http://127.0.0.1:${(server.address() as any).port}`,
  });
  const events: any[] = [],
    approvals: any[] = [];
  const c: Omit<EngineContext, "binary"> = {
    root,
    cwd: join(root, "task"),
    local: root,
    port: 12345,
    token: "task-fixture",
    session: {
      id: "session",
      engine: profile.id,
      designId: "design",
      title: "test",
      createdAt: "now",
      runs: [],
    },
    run: {
      id: "first",
      engine: profile.id,
      mode: "plan",
      prompt: "hello",
      status: "running",
      startedAt: "now",
      events: [],
    },
    emit: (kind, data) => {
      events.push({ kind, data });
    },
    approve: async (method, params) => {
      approvals.push({ method, params });
      return { accept: false };
    },
    remember: (id) => {
      c.session.threadId = id;
    },
    configured: (selection) => {
      c.run.cliModel = selection;
    },
  };
  await mkdir(c.cwd);
  return { c, store, events, approvals };
}
const turn = {
  text: "remember orchid-42",
  instructions: "Use provided tools only.",
  selection: {},
};

test("a failed first API turn retains handoff context and attachments for retry", async (t) => {
  let attempts = 0;
  const { c, store } = await setup(t, (body, res) => {
    attempts++;
    assert.match(JSON.stringify(body.messages), /handoff-summary/);
    assert.match(JSON.stringify(body.messages), /inherited-brief/);
    if (attempts === 1) {
      res.writeHead(503);
      res.end();
      return;
    }
    reply(res, [{ content: "received" }]);
  });
  c.session.handoffContext = "handoff-summary";
  const attachments = saveUploads(
    c.local,
    c.session.id,
    "inherited",
    decodeUploads([
      {
        name: "brief.txt",
        mime: "text/plain",
        data: Buffer.from("inherited-brief").toString("base64"),
      },
    ]),
  );
  c.session.inheritedAttachments = attachments.map((attachment) => ({
    runId: "inherited",
    attachment,
  }));
  const input = () => ({
    ...turn,
    text: `${c.session.threadId ? "" : c.session.handoffContext}\n${turn.text}`,
  });
  await assert.rejects(new ApiEngine(c, store).run(input()), /503/);
  assert.equal(c.session.threadId, undefined);
  await new ApiEngine(c, store).run(input());
  assert.ok(c.session.threadId);
  assert.equal(attempts, 2);
});

test("API engine executes scoped Skills, redacts split secrets and restores complete tool history", async (t) => {
  const requests: any[] = [];
  const { c, store, events, approvals } = await setup(t, (body, res) => {
    requests.push(body);
    assert.deepEqual(
      body.tools.map((x: any) => x.function.name),
      ["search_design_skills"],
    );
    if (requests.length === 1)
      return tool(res, "search_design_skills", '{"query":"mobile UI"}');
    if (requests.length === 2) {
      assert.match(body.messages.at(-1).content, /layout-grid/);
      assert.match(body.messages.at(-1).content, /task-fixture/);
      return reply(res, [
        { content: "ok fixture-" },
        { content: "secret-" },
        { content: "key done" },
        { reasoning_content: "PRIVATE_REASONING" },
      ]);
    }
    assert.ok(body.messages.some((m: any) => m.content === turn.text));
    assert.ok(body.messages.some((m: any) => m.role === "tool"));
    assert.doesNotMatch(
      JSON.stringify(body.messages),
      /PRIVATE_REASONING|fixture-secret-key/,
    );
    reply(res, [{ content: "orchid-42" }]);
  });
  await new ApiEngine(c, store).run(turn);
  assert.equal(approvals.length, 0);
  assert.equal(
    events
      .filter((e) => e.kind === "message.delta")
      .map((e) => e.data.text)
      .join(""),
    "ok [redacted] done",
  );
  assert.ok(
    events.some((e) => e.kind === "activity" && e.data.status === "completed"),
  );
  c.run.id = "second";
  await new ApiEngine(c, store).run({ ...turn, text: "recall" });
  assert.equal(requests.length, 3);
  const stored = await readFile(join(c.cwd, "api-history.json"), "utf8");
  assert.equal(JSON.parse(stored).turns.length, 2);
  assert.doesNotMatch(
    stored + JSON.stringify(events),
    /fixture-secret-key|PRIVATE_REASONING/,
  );
});

test("API engine returns denied and malformed tool results without executing the operation", async (t) => {
  let step = 0;
  const { c, store, events, approvals } = await setup(t, (body, res) => {
    step++;
    if (step === 1)
      return tool(res, "search_figma_tools", '{"query":"delete_node"}');
    if (step === 2) return tool(res, "delete_node", "{}");
    if (step === 3) {
      assert.match(body.messages.at(-1).content, /User declined/);
      return tool(res, "search_design_skills", "{broken");
    }
    assert.match(body.messages.at(-1).content, /error/);
    reply(res, [{ content: "operation declined" }]);
  });
  c.run.mode = "design";
  await new ApiEngine(c, store).run(turn);
  assert.equal(approvals.length, 1);
  assert.equal(approvals[0].params.tool, "delete_node");
  assert.equal(
    events.filter((e) => e.kind === "activity" && e.data.status === "failed")
      .length,
    2,
  );
});

test("API stop aborts an in-flight response without persisting incomplete tool calls", async (t) => {
  let began!: () => void;
  const started = new Promise<void>((resolve) => {
    began = resolve;
  });
  const { c, store, events } = await setup(t, (_body, res) => {
    res.writeHead(200, { "content-type": "text/event-stream" });
    res.write(
      'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"id":"partial","function":{"name":"search_design_skills","arguments":"{"}}]}}]}\n\n',
    );
    began();
  });
  const engine = new ApiEngine(c, store);
  const running = engine.run(turn);
  const rejected = assert.rejects(running);
  await started;
  await engine.stop();
  await rejected;
  assert.ok(!events.some((e) => e.kind === "activity"));
  await assert.rejects(readFile(join(c.cwd, "api-history.json")), {
    code: "ENOENT",
  });
});
