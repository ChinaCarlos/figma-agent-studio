import test from "node:test";
import assert from "node:assert/strict";
import {
  mkdtempSync,
  mkdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
  readdirSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SettingsStore } from "../packages/runtime/src/settings.js";
import {
  ApiAssistantStore,
  type SecretStore,
} from "../packages/runtime/src/api-assistants.js";
import { EngineRegistry } from "../packages/runtime/src/engines/registry.js";
import { SettingsClient } from "../packages/figma-plugin/src/ui/settings-client.js";
import {
  preferencesSchema,
  type SettingsSnapshot,
} from "../packages/shared/src/settings.js";

function folder(t: test.TestContext) {
  const root = mkdtempSync(join(tmpdir(), "studio-settings-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}
class MemorySecrets implements SecretStore {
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
test("one root settings file persists ordinary settings and keeps each section across writes", async (t) => {
  const root = folder(t),
    local = join(root, ".local");
  mkdirSync(local);
  // Old files are deliberately ignored, including malformed legacy values.
  writeFileSync(join(local, "api-assistants.json"), "old invalid cache");
  writeFileSync(
    join(local, "engines.json"),
    '{"binaries":{"codex":"old-codex"}}',
  );
  const settings = new SettingsStore(root);
  const registry = new EngineRegistry(root, local, 1, settings);
  assert.deepEqual(registry.settings, { binaries: {} });
  assert.deepEqual(registry.apiAssistants.list(), []);
  assert.equal(settings.snapshot().preferences.language, "en");
  const secrets = new MemorySecrets();
  const assistants = new ApiAssistantStore(local, secrets, settings);
  const profile = await assistants.save({
    name: "测试助手",
    baseUrl: "https://example.com/v1",
    model: "fixture",
    apiKey: "test-only-secret",
  });
  settings.patch({
    theme: "ember",
    language: "zh-CN",
    window: { width: 920, mode: "mini" },
    engines: {
      defaultEngine: profile.id,
      selections: { codex: { model: "fixture", effort: "high" } },
    },
  });
  registry.configure({ binaries: { codex: "/test/codex" } });
  settings.patch({
    designPreference: "wireframe",
    engines: { selections: { cursor: { model: "another" } } },
  });
  const reopened = new SettingsStore(root);
  assert.deepEqual(reopened.snapshot(), settings.snapshot());
  assert.equal(reopened.read("engines").binaries.codex, "/test/codex");
  assert.equal(reopened.read("apiAssistants").length, 1);
  assert.deepEqual(reopened.snapshot().preferences.engines.selections, {
    codex: { model: "fixture", effort: "high" },
    cursor: { model: "another" },
  });
  assert.deepEqual(reopened.snapshot().preferences.window, {
    width: 920,
    height: 760,
    mode: "mini",
  });
  assert.equal(
    (
      await new ApiAssistantStore(local, secrets, reopened).credentials(
        profile.id,
      )
    ).apiKey,
    "test-only-secret",
  );
  assert.doesNotMatch(
    readFileSync(settings.file, "utf8"),
    /test-only-secret|apiKey/,
  );
  assert.doesNotMatch(
    JSON.stringify(settings.snapshot()),
    /secretRef|apiAssistants/,
  );
  assert.equal(statSync(settings.file).mode & 0o777, 0o600);
  await assistants.remove(profile.id);
  assert.equal(settings.snapshot().preferences.engines.defaultEngine, "codex");
  assert.deepEqual(new SettingsStore(root).read("apiAssistants"), []);
  assert.equal(
    readFileSync(join(local, "api-assistants.json"), "utf8"),
    "old invalid cache",
  );
});

test("invalid preferences and disk failures preserve the previous settings", (t) => {
  const root = folder(t),
    settings = new SettingsStore(root);
  const before = settings.snapshot();
  for (const patch of [
    { theme: "bad" },
    { window: { width: -1 } },
    { apiKey: "secret" },
    { skills: [] },
  ])
    assert.throws(() => settings.patch(patch));
  assert.deepEqual(settings.snapshot(), before);
  rmSync(settings.file);
  mkdirSync(settings.file); // Force atomic rename failure, even under privileged test runners.
  assert.throws(() => settings.patch({ language: "fr" }), /settings.json/);
  assert.deepEqual(settings.snapshot(), before);
  assert.equal(readdirSync(root).length, 1);
  rmSync(settings.file, { recursive: true });
  writeFileSync(settings.file, "broken JSON");
  assert.throws(() => new SettingsStore(root), /settings.json/);
  assert.equal(readFileSync(settings.file, "utf8"), "broken JSON");
});

test("pending preferences survive late broadcasts; failures roll back without dropping newer edits", async () => {
  const requests: {
    resolve: (value: SettingsSnapshot) => void;
    reject: (error: Error) => void;
  }[] = [];
  const client = new SettingsClient(
    () => new Promise((resolve, reject) => requests.push({ resolve, reject })),
  );
  await assert.rejects(client.update({ theme: "ember" }));
  const snapshot = (
    revision: number,
    theme: string,
    language = "en",
  ): SettingsSnapshot => ({
    revision,
    preferences: preferencesSchema.parse({ theme, language }),
  });
  client.receive(snapshot(1, "light"));
  const orange = client.update({ theme: "ember" });
  const dark = client.update({ theme: "dark" });
  await Promise.resolve();
  assert.equal(requests.length, 1);
  client.receive(snapshot(2, "ember", "fr"));
  assert.equal(client.getSnapshot().preferences.theme, "dark");
  requests[0].resolve(snapshot(2, "ember", "fr"));
  await orange;
  await Promise.resolve();
  const rejected = assert.rejects(dark, /offline/);
  requests[1].reject(Error("offline"));
  await rejected;
  assert.equal(client.getSnapshot().preferences.theme, "ember");
  assert.equal(client.getSnapshot().preferences.language, "fr");
  client.receive(snapshot(1, "light"));
  assert.equal(client.getSnapshot().preferences.theme, "ember");
  assert.equal(client.getSnapshot().saving, false);
  const japanese = client.update({ language: "ja" });
  await Promise.resolve();
  requests[2].resolve(snapshot(3, "ember", "ja"));
  await japanese;
  assert.equal(client.getSnapshot().preferences.language, "ja");
});
test("obsolete task switches do not lock the new automatic workflow or reset other settings", (t) => {
  const root = mkdtempSync(join(tmpdir(), "auto-preference-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  writeFileSync(
    join(root, "settings.json"),
    JSON.stringify({
      preferences: {
        mode: "plan",
        outputStyle: "visual",
        language: "zh-CN",
        theme: "dark",
        preview: {
          enabled: true,
          scene: "op",
          device: "tablet",
          liveUpdate: false,
        },
      },
    }),
  );
  const store = new SettingsStore(root);
  const preferences = store.snapshot().preferences;
  assert.equal(preferences.designPreference, "auto");
  assert.equal("mode" in preferences, false);
  assert.equal("outputStyle" in preferences, false);
  assert.equal("enabled" in preferences.preview, false);
  assert.equal(preferences.preview.liveUpdate, false);
  assert.equal(preferences.theme, "dark");
  assert.equal(preferences.language, "zh-CN");
  store.patch({ designPreference: "visual" });
  assert.equal(
    new SettingsStore(root).snapshot().preferences.designPreference,
    "visual",
  );
});
