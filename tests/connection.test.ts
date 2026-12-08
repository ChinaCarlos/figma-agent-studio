import test from "node:test";
import assert from "node:assert/strict";
import { build } from "esbuild";
import {
  mkdtemp,
  mkdir,
  writeFile,
  symlink,
  rm,
  access,
  readFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import vm from "node:vm";
import WebSocket from "ws";
import { encode, decode } from "msgpackr";
import { detectCodex } from "../packages/runtime/src/codex-status.js";
import { readPluginMessage } from "../packages/shared/src/plugin-channel.js";

const root = resolve(import.meta.dirname, "..");
async function unusedPort() {
  const s = createServer();
  s.listen(0, "127.0.0.1");
  await once(s, "listening");
  const port = (s.address() as { port: number }).port;
  await new Promise<void>((r) => s.close(() => r()));
  return port;
}

test(
  "local clients connect without pairing and CLI installation can be detected after startup",
  { timeout: 20000 },
  async (t) => {
    const dir = await mkdtemp(join(tmpdir(), "studio-connection-"));
    const port = await unusedPort();
    const binary = join(dir, "codex-fixture");
    await writeFile(
      join(dir, "bridge.config.json"),
      JSON.stringify({
        host: "127.0.0.1",
        runtimePort: port,
        uiPort: port + 1,
      }),
    );
    await symlink(join(root, "node_modules"), join(dir, "node_modules"), "dir");
    await writeFile(join(dir, "package.json"), '{"type":"module"}');
    await build({
      entryPoints: [join(root, "packages/runtime/src/index.ts")],
      outfile: join(dir, "dist/runtime/index.js"),
      bundle: true,
      platform: "node",
      format: "esm",
      packages: "external",
      logLevel: "silent",
    });
    const child = spawn(
      process.execPath,
      [join(dir, "dist/runtime/index.js")],
      {
        env: { ...process.env, CODEX_BIN: binary },
        stdio: ["ignore", "pipe", "pipe"],
      },
    );
    let logs = "";
    child.stderr.on("data", (b) => (logs += b));
    t.after(async () => {
      const exited = once(child, "exit");
      child.kill("SIGTERM");
      await exited;
      await rm(dir, { recursive: true, force: true });
    });
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error(logs || "Runtime startup timeout")),
        5000,
      );
      child.stdout.on("data", (b) => {
        if (b.toString().includes("Figma Agent Studio:")) {
          clearTimeout(timer);
          resolve();
        }
      });
      child.once("error", reject);
    });
    const url = `http://127.0.0.1:${port}`;
    const post = (path: string, body: unknown, extra = {}) =>
      fetch(url + path, {
        method: "POST",
        headers: { "content-type": "application/json", ...extra },
        body: JSON.stringify(body),
      });
    let health = await fetch(url + "/health").then((r) => r.json());
    assert.equal(health.codex.status, "missing");
    assert.equal((await fetch(url + "/api/state")).status, 200);
    const skillState = await fetch(url + "/api/skills").then((r) => r.json());
    assert.equal(skillState.data.total, 0);
    assert.equal(skillState.data.cached, 0);
    const invalidSource = await post("/api/skills", {
      action: "add",
      url: "https://example.com/a/b",
    });
    assert.equal(invalidSource.status, 400);
    assert.equal(
      (
        await post(
          "/skills/search",
          {},
          { authorization: "Bearer expired-task" },
        )
      ).status,
      401,
    );
    assert.equal(
      (
        await post(
          "/api/skills",
          { action: "index", sourceId: "x" },
          { authorization: "Bearer expired-task" },
        )
      ).status,
      403,
    );
    assert.equal(
      (await post("/api/run", { mode: "plan", prompt: "test" })).status,
      400,
    );
    assert.equal(
      (await fetch(url + "/api/state").then((r) => r.json())).data.sessions
        .length,
      0,
    );
    await assert.rejects(access(join(dir, ".local/pairing-token")));
    assert.equal(
      (
        await fetch(url + "/api/state", {
          headers: { origin: "https://unrelated.example" },
        })
      ).status,
      403,
    );
    assert.equal(
      (await post("/files", {}, { authorization: "Bearer expired-task" }))
        .status,
      401,
    );
    const ws = new WebSocket(url.replace("http", "ws") + "/ws", {
      origin: "null",
    });
    t.after(() => ws.terminate());
    const inbox: any[] = [];
    ws.on("message", (raw) => {
      const message = decode(Buffer.from(raw as Buffer));
      inbox.push(message);
      if (message.type === "bridge.request")
        ws.send(
          encode({
            type: "bridge.response",
            requestId: message.requestId,
            ok: true,
            data: { nodes: [] },
          }),
        );
    });
    await once(ws, "open");
    ws.send(encode({ type: "hello", protocol: 1 }));
    const until = async (fn: () => boolean) => {
      for (let i = 0; i < 100; i++) {
        if (fn()) return;
        await new Promise((r) => setTimeout(r, 10));
      }
      throw new Error("Expected protocol message was not received");
    };
    await until(() => inbox.some((m) => m.type === "ready"));
    const initial = await fetch(url + "/api/settings").then((r) => r.json());
    assert.equal(initial.data.preferences.language, "en");
    const saved = await post("/api/settings", {
      language: "fr",
      theme: "dark",
      window: { mode: "mini" },
    }).then((r) => r.json());
    assert.equal(saved.data.preferences.theme, "dark");
    await until(() =>
      inbox.some(
        (m) =>
          m.type === "settings.state" &&
          m.settings.revision === saved.data.revision,
      ),
    );
    assert.equal(
      (await fetch(url + "/api/state").then((r) => r.json())).data.settings
        .preferences.language,
      "fr",
    );
    assert.equal(
      JSON.parse(await readFile(join(dir, "settings.json"), "utf8")).preferences
        .window.mode,
      "mini",
    );
    assert.equal((await post("/api/settings", { theme: "bad" })).status, 400);
    assert.equal((await post("/api/settings", { skills: [] })).status, 400);
    assert.equal(
      (
        await post(
          "/api/settings",
          { language: "en" },
          { authorization: "Bearer expired-task" },
        )
      ).status,
      403,
    );
    assert.equal(
      (
        await post(
          "/api/settings",
          { language: "en" },
          { origin: "https://unrelated.example" },
        )
      ).status,
      403,
    );
    assert.equal(
      (
        await post(
          "/api/settings",
          { language: "en" },
          { "content-type": "text/plain" },
        )
      ).status,
      400,
    );
    // Figma context may arrive after the UI websocket is already ready.
    ws.send(
      encode({
        type: "target",
        target: {
          instanceId: "fixture",
          fileKey: "file",
          fileName: "Fixture",
          pageId: "page",
          pageName: "Page",
          selection: [],
        },
      }),
    );
    await until(() =>
      inbox.some((m) => m.type === "state" && m.state.targets.length === 1),
    );
    assert.equal(
      (await post("/files", {}).then((r) => r.json())).data.length,
      1,
    );
    assert.equal(
      (await post("/rpc", { tool: "get_selection" }).then((r) => r.json())).ok,
      true,
    );
    await writeFile(binary, '#!/bin/sh\nprintf "codex-cli fixture\\n"\n', {
      mode: 0o700,
    });
    const check = await post("/api/diagnostics", {}).then((r) => r.json());
    assert.equal(check.data.codex.status, "available");
    await until(() =>
      inbox.some(
        (m) => m.type === "codex.status" && m.codex.status === "available",
      ),
    );
    ws.close();
    await once(ws, "close");
  },
);

test("CLI executable failures are distinguished from missing installation", async () => {
  assert.equal(
    (await detectCodex("/path/that/does/not/exist/codex")).status,
    "missing",
  );
  assert.equal((await detectCodex("/usr/bin/false")).status, "error");
});

test("plugin startup survives private fileKey access and only accepts its UI channel", async () => {
  const output = await build({
    entryPoints: [join(root, "packages/figma-plugin/src/main/index.ts")],
    bundle: true,
    write: false,
    platform: "browser",
    format: "iife",
    target: "es2018",
    define: { __PLUGIN_VERSION__: '"test"' },
    logLevel: "silent",
  });
  const messages: any[] = [];
  const storage = new Map<string, any>([
    [
      "figma-agent-studio.connection",
      { token: "legacy-unused", theme: "ember" },
    ],
  ]);
  const pluginData = new Map();
  const figma: any = {
    showUI: () => {},
    on: () => {},
    get fileKey() {
      throw new Error("Private API unavailable");
    },
    root: {
      name: "Fixture",
      getPluginData: (key: string) => pluginData.get(key) || "",
      setPluginData: (key: string, v: string) => pluginData.set(key, v),
    },
    currentPage: { id: "0:1", name: "Page 1", selection: [] },
    clientStorage: {
      getAsync: async (key: string) => storage.get(key),
      setAsync: async (key: string, v: any) => storage.set(key, v),
    },
    ui: { postMessage: (m: any) => messages.push(m), resize: () => {} },
  };
  vm.runInNewContext(output.outputFiles[0].text, {
    figma,
    __html__: "",
    console,
  });
  await figma.ui.onmessage({ type: "studio.ready", channelId: "current-ui" });
  const context = messages.find((m) => m.type === "studio.context");
  assert.equal(context.target.fileName, "Fixture");
  assert.match(context.target.fileKey, /^local-/);
  assert.equal(
    readPluginMessage({ pluginMessage: context }, "current-ui"),
    context,
  );
  assert.equal(
    readPluginMessage({ pluginMessage: context }, "other-ui"),
    undefined,
  );
  assert.equal(
    messages.some((m) => m.type === "studio.appearance"),
    false,
  );
  assert.equal(
    storage.get("figma-agent-studio.connection").token,
    "legacy-unused",
  );
  await figma.ui.onmessage({
    type: "studio.save-engines",
    channelId: "current-ui",
    preferences: { defaultEngine: "cursor" },
  });
  assert.equal(storage.has("figma-agent-studio.engines"), false);
  messages.length = 0;
  await figma.ui.onmessage({ type: "studio.ready", channelId: "new-ui" });
  assert.equal(
    messages.some((m) => m.type === "studio.engines"),
    false,
  );
  assert.equal(
    messages.find((m) => m.type === "studio.context").target.fileKey,
    context.target.fileKey,
  );
});
