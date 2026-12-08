import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { once } from "node:events";
import { mkdtemp, readFile, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  ApiAssistantStore,
  type SecretStore,
} from "../packages/runtime/src/api-assistants.js";
import { apiAssistantDraftSchema } from "../packages/shared/src/api-assistants.js";
import {
  savedEnginePreferences,
  reconcileEnginePreferences,
} from "../packages/shared/src/engines.js";
import {
  probeApi,
  streamChat,
  readApiModels,
} from "../packages/runtime/src/engines/api-client.js";

export class MemorySecrets implements SecretStore {
  values = new Map<string, string>();
  async get(id: string) {
    return this.values.get(id) ?? null;
  }
  async set(id: string, value: string) {
    this.values.set(id, value);
  }
  async delete(id: string) {
    this.values.delete(id);
  }
}
const draft = (name = "测试助手") =>
  apiAssistantDraftSchema.parse({
    name,
    baseUrl: "https://example.com/v1/",
    model: "model-a",
    apiKey: "fixture-private-key",
  });
test("deleted assistants reconcile default and all model preferences after server hydration", () => {
  const removed = "api-11111111-1111-1111-1111-111111111111";
  const kept = "api-22222222-2222-2222-2222-222222222222";
  const preferences = savedEnginePreferences({
    defaultEngine: removed,
    selections: {
      codex: { model: "codex-model" },
      [removed]: { model: "old-model" },
      [kept]: { model: "kept-model" },
    },
  });
  assert.equal(reconcileEnginePreferences(preferences, undefined), preferences);
  const result = reconcileEnginePreferences(preferences, [{ id: kept }]);
  assert.equal(result.defaultEngine, "codex");
  assert.deepEqual(result.selections, {
    codex: { model: "codex-model" },
    [kept]: { model: "kept-model" },
  });
  assert.equal(reconcileEnginePreferences(result, [{ id: kept }]), result);
  const withOtherDefault = reconcileEnginePreferences(
    { ...preferences, defaultEngine: kept },
    [{ id: kept }],
  );
  assert.equal(withOtherDefault.defaultEngine, kept);
  assert.equal(withOtherDefault.selections[removed], undefined);
});
async function folder(t: any) {
  const path = await mkdtemp(join(tmpdir(), "studio-api-"));
  t.after(() => rm(path, { recursive: true, force: true }));
  return path;
}
test("configuration writes stay busy until queued keychain operations finish, including failure", async (t) => {
  const secrets = new MemorySecrets();
  let release!: () => void;
  let started!: () => void;
  const entered = new Promise<void>((resolve) => {
    started = resolve;
  });
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const set = secrets.set.bind(secrets);
  secrets.set = async (id, value) => {
    started();
    await gate;
    await set(id, value);
  };
  const store = new ApiAssistantStore(await folder(t), secrets);
  const saving = store.save(draft());
  assert.equal(store.busy, true);
  await entered;
  assert.equal(store.busy, true);
  release();
  const saved = await saving;
  assert.equal(store.busy, false);
  secrets.delete = async () => {
    throw Error("credential store locked");
  };
  await assert.rejects(store.remove(saved.id), /locked/);
  assert.equal(store.busy, false);
  assert.equal(store.list().length, 1);
});
test("API configuration validates six Unicode characters, protocols and destination URLs", () => {
  assert.equal(draft("一二三四五六").name.length, 6);
  assert.equal(Array.from(draft("😀😀😀😀😀😀").name).length, 6);
  assert.throws(() => draft("1234567"));
  for (const baseUrl of [
    "http://remote.example",
    "https://key@example.com",
    "https://example.com?key=x",
    "https://example.com/chat/completions",
    "file:///tmp/key",
    "https://example.com/#x",
  ])
    assert.equal(
      apiAssistantDraftSchema.safeParse({ ...draft(), baseUrl }).success,
      false,
      baseUrl,
    );
  assert.equal(draft().baseUrl, "https://example.com/v1");
  assert.ok(
    apiAssistantDraftSchema.safeParse({
      ...draft(),
      baseUrl: "http://127.0.0.1:1234/v1",
    }).success,
  );
});
test("multiple assistants isolate secrets, survive reload and delete only the selected profile", async (t) => {
  const local = await folder(t),
    secrets = new MemorySecrets();
  const store = new ApiAssistantStore(local, secrets);
  const one = await store.save(draft("助手一"));
  const two = await store.save({
    ...draft("助手二"),
    apiKey: "other-private-key",
  });
  assert.notEqual(one.id, two.id);
  assert.equal(store.list().length, 2);
  assert.doesNotMatch(
    await readFile(join(local, "api-assistants.json"), "utf8"),
    /private-key|apiKey/,
  );
  assert.doesNotMatch(JSON.stringify(store.list()), /secretRef|private-key/);
  const restarted = new ApiAssistantStore(local, secrets);
  assert.equal(
    (await restarted.credentials(one.id)).apiKey,
    "fixture-private-key",
  );
  await assert.rejects(
    restarted.save({
      ...draft("助手一"),
      id: one.id,
      apiKey: "",
      baseUrl: "https://elsewhere.example",
    }),
    /重新填写/,
  );
  const renamed = await restarted.save({
    ...draft("改名助手"),
    id: one.id,
    apiKey: "",
  });
  assert.equal(renamed.id, one.id);
  assert.equal(renamed.revision, one.revision);
  assert.equal(secrets.values.size, 2);
  await writeFile(join(local, "chat-history.json"), "keep");
  await restarted.remove(one.id);
  assert.equal(secrets.values.size, 1);
  assert.equal(
    (await restarted.credentials(two.id)).apiKey,
    "other-private-key",
  );
  assert.equal(
    await readFile(join(local, "chat-history.json"), "utf8"),
    "keep",
  );
  await assert.rejects(restarted.credentials(one.id), /已被删除/);
  const prefs = savedEnginePreferences({
    defaultEngine: two.id,
    selections: { [one.id]: { model: "a" }, [two.id]: { model: "b" } },
  });
  assert.equal(prefs.defaultEngine, two.id);
  assert.equal(prefs.selections[one.id]?.model, "a");
});

async function provider(
  t: any,
  handler: (body: any, res: any, url: string) => void,
) {
  const server = createServer(async (req, res) => {
    let text = "";
    for await (const part of req) text += part;
    assert.equal(req.headers.authorization, "Bearer fixture-private-key");
    handler(text ? JSON.parse(text) : undefined, res, req.url!);
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => {
    server.closeAllConnections();
    server.close();
  });
  return {
    ...draft(),
    baseUrl: `http://127.0.0.1:${(server.address() as any).port}`,
  };
}
function sse(res: any, deltas: any[], finish = "stop") {
  res.writeHead(200, { "content-type": "text/event-stream" });
  for (const delta of deltas)
    res.write(`data: ${JSON.stringify({ choices: [{ delta }] })}\r\n\r\n`);
  res.end(
    `data: ${JSON.stringify({ choices: [{ delta: {}, finish_reason: finish }] })}\n\ndata: [DONE]\n\n`,
  );
}
test("probe checks streaming and an actual tool result round trip without requiring model listing", async (t) => {
  const calls: any[] = [];
  const config = await provider(t, (body, res, url) => {
    assert.equal(url, "/chat/completions");
    calls.push(body);
    if (!body.tools) return sse(res, [{ content: "O" }, { content: "K" }]);
    const tool = body.messages.find((m: any) => m.role === "tool");
    if (tool) return sse(res, [{ content: JSON.parse(tool.content).code }]);
    sse(
      res,
      [
        {
          tool_calls: [
            {
              index: 0,
              id: "tool-1",
              function: { name: "connection_", arguments: "{" },
            },
          ],
        },
        {
          tool_calls: [
            { index: 0, function: { name: "probe", arguments: "}" } },
          ],
        },
      ],
      "tool_calls",
    );
  });
  const result = await probeApi(config, "fixture-private-key");
  assert.deepEqual(
    [result.chat, result.streaming, result.tools],
    [true, true, true],
  );
  assert.equal(calls.length, 3);
  assert.equal(
    calls[2].messages[1].tool_calls[0].function.name,
    "connection_probe",
  );
});
test("an interrupted SSE response never executes a partial tool call; HTTP errors never echo keys", async (t) => {
  const config = await provider(t, (_, res, url) => {
    if (url === "/models") {
      res.writeHead(401);
      res.end("fixture-private-key");
      return;
    }
    res.writeHead(200, { "content-type": "text/event-stream" });
    res.end(
      'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"id":"x","function":{"name":"apply_design","arguments":"{}"}}]}}]}\n\n',
    );
  });
  await assert.rejects(
    streamChat(
      config,
      "fixture-private-key",
      [],
      [],
      new AbortController().signal,
      () => {},
    ),
    /未完整/,
  );
  await assert.rejects(
    readApiModels(config, "fixture-private-key"),
    (error: any) =>
      /401/.test(error.message) &&
      !error.message.includes("fixture-private-key"),
  );
});
test("changing a tested configuration clears its tool readiness and profiles never trust client test results", async (t) => {
  const store = new ApiAssistantStore(await folder(t), new MemorySecrets());
  const input = draft();
  const successful = {
    checkedAt: new Date().toISOString(),
    chat: true,
    streaming: true,
    tools: true,
    latencyMs: 10,
  };
  await store.probe(input, async () => successful);
  const saved = await store.save(input);
  assert.equal(saved.test?.tools, true);
  const changed = await store.save({
    ...input,
    id: saved.id,
    model: "another-model",
    apiKey: "",
  });
  assert.equal(changed.test, undefined);
  assert.equal(changed.revision, saved.revision + 1);
  assert.equal(
    apiAssistantDraftSchema.safeParse({ ...input, test: successful }).success,
    false,
  );
});
