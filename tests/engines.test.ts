import test from "node:test";
import assert from "node:assert/strict";
import {
  mkdtemp,
  mkdir,
  readFile,
  writeFile,
  rm,
  access,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { StdioRpc } from "../packages/runtime/src/engines/rpc.js";
import {
  ClaudeEngine,
  normalizeClaudeMessage,
} from "../packages/runtime/src/engines/claude.js";
import {
  CursorEngine,
  cursorScopedTool,
  cursorCatalog,
  normalizeCursorUpdate,
} from "../packages/runtime/src/engines/cursor.js";
import {
  detectEngine,
  EngineRegistry,
} from "../packages/runtime/src/engines/registry.js";
import {
  automaticTool,
  publicError,
} from "../packages/runtime/src/engines/common.js";
import { savedEnginePreferences } from "../packages/shared/src/engines.js";
import { createHandoff } from "../packages/runtime/src/handoff.js";
import {
  saveUploads,
  decodeUploads,
  taskDirectory,
  attachmentPath,
} from "../packages/runtime/src/attachments.js";
import type { EngineContext } from "../packages/runtime/src/engines/types.js";

async function workspace(t: any) {
  const dir = await mkdtemp(join(tmpdir(), "studio-engine-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}
function context(dir: string, engine: "claude-code" | "cursor" = "cursor") {
  const events: any[] = [],
    approvals: any[] = [];
  const session: EngineContext["session"] = {
    id: "session",
    engine,
    title: "Test",
    createdAt: "now",
    designId: "design",
    runs: [],
  };
  const run: EngineContext["run"] = {
    id: "run",
    engine,
    mode: "plan",
    prompt: "hello",
    status: "running",
    startedAt: "now",
    events: [],
  };
  const c: EngineContext = {
    root: dir,
    local: dir,
    cwd: taskDirectory(dir, session.id),
    binary: "fixture",
    token: "scoped-fixture",
    port: 12345,
    session,
    run,
    emit: (kind, data) => events.push({ kind, data }),
    approve: async (method, params) => {
      approvals.push({ method, params });
      return { accept: false };
    },
    remember: (id, hash) => {
      session.threadId = id;
      if (hash) session.instructionHash = hash;
    },
    configured: (selection) => {
      run.cliModel = selection;
    },
  };
  return { c, events, approvals };
}
const fixture = `#!/usr/bin/env node
const {createInterface}=require('node:readline');
if(process.argv.includes('--version')) { console.log('fixture 1.0'); process.exit(0); }
if(process.argv.includes('status')) { console.log(JSON.stringify({loggedIn:false, token:'never-expose'})); process.exit(1); }
const send=x=>process.stdout.write(JSON.stringify({jsonrpc:'2.0',...x})+'\\n');
let promptId;
createInterface({input:process.stdin}).on('line',line=>{
 const m=JSON.parse(line), p=m.params||{};
 const respond=result=>send({id:m.id,result});
 if(m.method==='initialize') return respond({agentCapabilities:{loadSession:true,promptCapabilities:{image:true}}});
 if(m.method==='session/new'||m.method==='session/load') {
  if(m.method==='session/load') send({method:'session/update',params:{update:{sessionUpdate:'agent_message_chunk',content:{type:'text',text:'OLD REPLAY'}}}});
  return respond({sessionId:'native-cursor',models:{currentModelId:'model-a',availableModels:[{modelId:'model-a',name:'A'},{modelId:'model-b',name:'B'}]}});
 }
 if(m.method==='session/set_model'||m.method==='session/set_mode') return respond({});
 if(m.method==='session/prompt') {
  promptId=m.id;
  send({method:'session/update',params:{update:{sessionUpdate:'agent_thought_chunk',content:{type:'text',text:'private-thinking'}}}});
  send({method:'session/update',params:{update:{sessionUpdate:'agent_message_chunk',content:{type:'text',text:'Fresh reply'}}}});
  return send({id:77,method:'session/request_permission',params:{toolCall:{title:'Custom action',rawInput:{command:'echo safe'}},options:[{kind:'allow_once',optionId:'first',name:'First choice'},{kind:'allow_once',optionId:'second',name:'Second choice'},{kind:'reject_once',optionId:'reject',name:'Decline'}]}});
 }
 if(m.id===77) { send({method:'session/update',params:{update:{sessionUpdate:'tool_call',toolCallId:'tool',title:JSON.stringify(m.result),status:'completed'}}}); return send({id:promptId,result:{stopReason:'end_turn'}}); }
 if(m.method==='echo') return respond(p);
 if(m.method==='crash') process.exit(2);
});
`;
async function binary(dir: string) {
  const path = join(dir, "fixture.cjs");
  await writeFile(path, fixture, { mode: 0o700 });
  return path;
}

test("engine preferences isolate models and reject invalid engines; routine MCP scope stays narrow", () => {
  const p = savedEnginePreferences({
    defaultEngine: "cursor",
    selections: {
      codex: { model: "one", effort: "high" },
      cursor: { model: "two" },
    },
  });
  assert.equal(p.defaultEngine, "cursor");
  assert.equal(p.selections.codex?.effort, "high");
  assert.equal(p.selections.cursor?.effort, undefined);
  assert.equal(
    savedEnginePreferences({ defaultEngine: "unknown" }).defaultEngine,
    "codex",
  );
  assert.ok(automaticTool("mcp__figma_studio__search_design_skills", "plan"));
  assert.ok(!automaticTool("mcp__figma_studio__apply_design", "plan"));
  assert.ok(automaticTool("mcp__figma_studio__apply_design", "design"));
  assert.ok(!automaticTool("mcp__other__apply_design", "design"));
  assert.ok(!automaticTool("mcp__figma_studio__delete_node", "design"));
  assert.doesNotMatch(
    publicError("Bearer secret-value sk-abcdefghijk"),
    /secret-value|abcdefghijk/,
  );
});
test("CLI detection distinguishes missing, executable and unsigned-in; no credentials in status", async (t) => {
  const dir = await workspace(t),
    bin = await binary(dir);
  const result = await detectEngine("claude-code", bin);
  assert.equal(result.status, "available");
  assert.equal(result.auth, "required");
  assert.doesNotMatch(JSON.stringify(result), /never-expose/);
  assert.equal(
    (await detectEngine("cursor", join(dir, "missing"))).status,
    "missing",
  );
  const r = new EngineRegistry(dir, dir, 12345);
  r.configure({ binaries: { cursor: bin } });
  assert.equal(new EngineRegistry(dir, dir, 12345).binary("cursor"), bin);
  assert.throws(
    () => r.configure({ binaries: { cursor: "cursor-agent --force" } }),
    /参数/,
  );
});
test("RPC handles responses, timeout, process death and idempotent stop without leaked requests", async (t) => {
  const dir = await workspace(t),
    bin = await binary(dir),
    rpc = new StdioRpc();
  rpc.start(bin, ["acp"], dir);
  t.after(() => rpc.stop());
  assert.deepEqual(await rpc.call("echo", { one: 1 }), { one: 1 });
  await assert.rejects(rpc.call("wait", {}, 25), /timed out/);
  const pending = rpc.call("wait", {}, 0);
  void pending.catch(() => {});
  await Promise.all([rpc.stop(), rpc.stop()]);
  await assert.rejects(pending, /closed/);
  await assert.rejects(rpc.call("echo", {}), /not connected/);
  const dead = new StdioRpc();
  dead.start(bin, [], dir);
  await assert.rejects(dead.call("crash", {}), /closed/);
  await dead.stop();
});
test("Cursor ACP selects model, forwards native choices, suppresses replay/thoughts, resumes and removes config copy", async (t) => {
  const dir = await workspace(t),
    { c, events, approvals } = context(dir);
  await mkdir(c.cwd, { recursive: true });
  c.binary = await binary(dir);
  c.approve = async (method, params) => {
    approvals.push({ method, params });
    return { optionId: "second" };
  };
  let engine = new CursorEngine(c);
  try {
    await engine.run({
      text: "hello",
      instructions: "design rules",
      selection: { model: "model-b" },
    });
  } finally {
    await engine.stop();
  }
  assert.equal(c.session.threadId, "native-cursor");
  assert.equal(c.run.cliModel?.model, "model-b");
  assert.ok(c.session.instructionHash);
  assert.equal(approvals.length, 1);
  assert.match(JSON.stringify(events), /second/);
  assert.doesNotMatch(JSON.stringify(events), /private-thinking/);
  await assert.rejects(access(join(c.cwd, ".cursor-agent", "cli-config.json")));
  events.length = 0;
  engine = new CursorEngine(c);
  try {
    await engine.run({
      text: "continue",
      instructions: "design rules",
      selection: {},
    });
  } finally {
    await engine.stop();
  }
  assert.doesNotMatch(JSON.stringify(events), /OLD REPLAY/);
  assert.equal(
    events.find((e) => e.kind === "message.completed").data.text,
    "Fresh reply",
  );
});
test("Cursor rejects unsupported model capabilities and thought chunks are never public summaries", () => {
  assert.throws(() => cursorCatalog({}), /capabilities/);
  assert.equal(
    normalizeCursorUpdate({
      sessionUpdate: "agent_thought_chunk",
      content: { type: "text", text: "secret" },
    }),
    undefined,
  );
  assert.deepEqual(
    normalizeClaudeMessage({
      type: "assistant",
      message: { content: [{ type: "thinking", thinking: "secret" }] },
    }),
    [],
  );
});
test("Claude adapter uses native resume, images and scoped MCP with per-tool approvals", async (t) => {
  const dir = await workspace(t),
    { c, events, approvals } = context(dir, "claude-code");
  c.session.threadId = "native-claude";
  c.run.mode = "design";
  c.run.attachments = saveUploads(
    dir,
    c.session.id,
    c.run.id,
    decodeUploads([
      {
        name: "ref.png",
        mime: "image/png",
        data: Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]).toString("base64"),
      },
    ]),
  );
  let options: any, prompt: any;
  const engine = new ClaudeEngine(c, {
    models: async () => ({
      models: [
        { model: "sonnet", displayName: "Sonnet", efforts: ["low", "high"] },
      ],
      defaultModel: "sonnet",
    }),
    query: ((input: any) => {
      options = input.options;
      return {
        close() {},
        async *[Symbol.asyncIterator]() {
          for await (const message of input.prompt) prompt = message;
          yield {
            type: "system",
            subtype: "init",
            session_id: "native-claude",
            model: "sonnet-actual",
          };
          yield {
            type: "stream_event",
            event: { type: "message_start", message: { id: "reply" } },
          };
          yield {
            type: "stream_event",
            event: {
              type: "content_block_delta",
              delta: { type: "text_delta", text: "Hello" },
            },
          };
          yield {
            type: "assistant",
            message: {
              id: "reply",
              content: [
                { type: "text", text: "Hello" },
                { type: "thinking", thinking: "private" },
              ],
            },
          };
          yield {
            type: "result",
            subtype: "success",
            session_id: "native-claude",
          };
        },
      };
    }) as any,
  });
  await engine.run({
    text: "hello",
    instructions: "current rules",
    selection: { effort: "high" },
  });
  assert.equal(options.resume, "native-claude");
  assert.equal(options.effort, "high");
  assert.equal(options.strictMcpConfig, true);
  assert.equal(options.permissionMode, "default");
  assert.equal(options.systemPrompt.append, "current rules");
  assert.equal(options.settings.disableAllHooks, true);
  assert.equal(prompt.message.content[1].source.media_type, "image/png");
  assert.equal(c.run.cliModel?.model, "sonnet-actual");
  const signal = new AbortController().signal;
  assert.equal(
    (
      await options.canUseTool(
        "mcp__figma_studio__apply_design",
        {},
        { signal },
      )
    ).behavior,
    "allow",
  );
  assert.equal(
    (await options.canUseTool("Bash", { command: "echo hello" }, { signal }))
      .behavior,
    "deny",
  );
  assert.equal(approvals.length, 1);
  assert.doesNotMatch(JSON.stringify(events), /private/);
  await engine.stop();
  assert.equal(options.abortController.signal.aborted, true);
});
test("Claude task failures do not become successful completions", async (t) => {
  const dir = await workspace(t),
    { c } = context(dir, "claude-code");
  const engine = new ClaudeEngine(c, {
    models: async () => ({
      models: [{ model: "default", displayName: "Default", efforts: [] }],
      defaultModel: "default",
    }),
    query: (() => ({
      close() {},
      async *[Symbol.asyncIterator]() {
        yield {
          type: "result",
          subtype: "error_during_execution",
          is_error: true,
          errors: ["fixture failure"],
        };
      },
    })) as any,
  });
  await assert.rejects(
    engine.run({ text: "test", instructions: "rules", selection: {} }),
    /fixture failure/,
  );
  await engine.stop();
});
test("handoff keeps design scope but creates independent native history and attachment copies across engines", async (t) => {
  const dir = await workspace(t),
    { c } = context(dir, "claude-code");
  c.session.threadId = "do-not-reuse";
  c.session.instructionHash = "do-not-reuse";
  c.run.attachments = saveUploads(
    dir,
    c.session.id,
    c.run.id,
    decodeUploads([
      {
        name: "brief.txt",
        mime: "text/plain",
        data: Buffer.from("brief").toString("base64"),
      },
    ]),
  );
  c.run.events = [
    {
      id: 1,
      runId: c.run.id,
      time: "now",
      kind: "message.delta",
      data: { itemId: "msg", text: "Latest answer" },
    },
  ];
  c.session.runs.push(c.run);
  const next = await createHandoff(dir, c.session, "cursor");
  assert.equal(next.designId, c.session.designId);
  assert.equal(next.parentSessionId, c.session.id);
  assert.equal(next.threadId, undefined);
  assert.equal(next.instructionHash, undefined);
  assert.match(next.handoffContext!, /Latest answer/);
  await rm(c.cwd, { recursive: true, force: true });
  assert.equal(
    await readFile(
      attachmentPath(dir, next.id, c.run.id, c.run.attachments[0]),
      "utf8",
    ),
    "brief",
  );
  const third = await createHandoff(dir, next, "codex");
  await rm(taskDirectory(dir, next.id), { recursive: true, force: true });
  assert.equal(
    await readFile(
      attachmentPath(dir, third.id, c.run.id, c.run.attachments[0]),
      "utf8",
    ),
    "brief",
  );
  await assert.rejects(createHandoff(dir, third, "codex"), /不同/);
});

test("Cursor only recognizes scoped MCP titles, including native per-tool server names", () => {
  assert.equal(cursorScopedTool("figma_studio: apply_design"), "apply_design");
  assert.equal(
    cursorScopedTool("figma_studio-search_design_skills: search_design_skills"),
    "search_design_skills",
  );
  assert.equal(cursorScopedTool("figma_studio-other: apply_design"), undefined);
  assert.equal(cursorScopedTool("other: apply_design"), undefined);
});
