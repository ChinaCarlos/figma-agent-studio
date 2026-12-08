import { createHash, randomUUID } from "node:crypto";
import { readFileSync, writeFileSync, renameSync, existsSync } from "node:fs";
import { join } from "node:path";
import {
  apiAssistantConfigSchema,
  apiAssistantDraftSchema,
  type ApiAssistant,
  type ApiAssistantConfig,
  type ApiAssistantDraft,
  type ApiProbeResult,
} from "../../shared/src/api-assistants.js";
import { customAssistantIdSchema } from "../../shared/src/engines.js";

export interface SecretStore {
  get(id: string): Promise<string | null>;
  set(id: string, value: string): Promise<void>;
  delete(id: string): Promise<void>;
}
export class SystemSecretStore implements SecretStore {
  private service: string;
  constructor(local: string) {
    this.service = `figma-agent-studio-${createHash("sha256").update(local).digest("hex").slice(0, 16)}`;
  }
  private async entry(id: string) {
    try {
      const { AsyncEntry } = await import("@napi-rs/keyring");
      return new AsyncEntry(this.service, id, {
        linux: { store: "secret-service" },
      });
    } catch {
      throw Error("系统密钥库不可用，请解锁钥匙串或启用系统凭据服务。");
    }
  }
  async get(id: string) {
    try {
      return await (await this.entry(id)).getPassword();
    } catch {
      throw Error("无法读取系统密钥库，请解锁后重试。");
    }
  }
  async set(id: string, value: string) {
    try {
      await (await this.entry(id)).setPassword(value);
    } catch {
      throw Error("无法保存到系统密钥库，配置未保存。");
    }
  }
  async delete(id: string) {
    try {
      await (await this.entry(id)).deleteCredential();
    } catch {
      throw Error("无法从系统密钥库删除凭据，请解锁后重试。");
    }
  }
}
type Stored = ApiAssistant & { secretRef: string };
export class ApiAssistantStore {
  private profiles: Stored[] = [];
  private file: string;
  private queue = Promise.resolve();
  private pendingMutations = 0;
  get busy() {
    return this.pendingMutations > 0;
  }
  private tests = new Map<string, ApiProbeResult>();
  constructor(
    local: string,
    readonly secrets: SecretStore = new SystemSecretStore(local),
  ) {
    this.file = join(local, "api-assistants.json");
    if (existsSync(this.file)) {
      const input = JSON.parse(readFileSync(this.file, "utf8"));
      if (input.version !== 1 || !Array.isArray(input.profiles))
        throw Error("Unsupported API assistant configuration");
      this.profiles = input.profiles.map((p: Stored) => ({
        ...apiAssistantConfigSchema.parse(pickConfig(p)),
        id: customAssistantIdSchema.parse(p.id),
        secretRef: p.secretRef,
        hasKey: true,
        revision: p.revision || 1,
        test: p.test,
      }));
      if (
        this.profiles.some(
          (p) =>
            typeof p.secretRef !== "string" ||
            !/^[a-z0-9-]+$/.test(p.secretRef),
        )
      )
        throw Error("Invalid secret reference");
    }
  }
  list(): ApiAssistant[] {
    return this.profiles.map(({ secretRef, ...p }) => ({ ...p }));
  }
  find(id: string) {
    return this.list().find((p) => p.id === id);
  }
  private persist(next: Stored[]) {
    writeFileSync(
      this.file + ".tmp",
      JSON.stringify({ version: 1, profiles: next }),
      { mode: 0o600 },
    );
    renameSync(this.file + ".tmp", this.file);
    this.profiles = next;
  }
  private serial<T>(fn: () => Promise<T>): Promise<T> {
    this.pendingMutations++;
    const next = this.queue.then(fn).finally(() => {
      this.pendingMutations--;
    });
    this.queue = next.then(
      () => {},
      () => {},
    );
    return next;
  }
  async resolve(input: unknown) {
    const draft = apiAssistantDraftSchema.parse(input);
    const old = draft.id
      ? this.profiles.find((p) => p.id === draft.id)
      : undefined;
    if (draft.id && !old)
      throw Error("自定义助手已被删除，请新建或选择其他助手。");
    if (old && draft.baseUrl !== old.baseUrl && !draft.apiKey)
      throw Error("接口地址已变化，请重新填写 API Key。");
    const apiKey =
      draft.apiKey || (old ? await this.secrets.get(old.secretRef) : null);
    if (!apiKey) throw Error("请填写 API Key。");
    return {
      config: apiAssistantConfigSchema.parse(pickConfig(draft)),
      apiKey,
      old,
    };
  }
  async credentials(id: string) {
    const old = this.profiles.find((p) => p.id === id);
    if (!old) throw Error("自定义助手已被删除，请新建或选择其他助手。");
    return this.resolve({ ...pickConfig(old), id });
  }
  private fingerprint(config: ApiAssistantConfig, key: string) {
    return createHash("sha256")
      .update(JSON.stringify(config))
      .update(key)
      .digest("hex");
  }
  async save(input: unknown) {
    return this.serial(async () => {
      const { config, apiKey, old } = await this.resolve(input);
      if (
        this.profiles.some(
          (p) =>
            p.id !== old?.id &&
            p.name.toLowerCase() === config.name.toLowerCase(),
        )
      )
        throw Error("已有同名助手，请换一个名称。");
      if (!old && this.profiles.length >= 30)
        throw Error("最多支持 30 个自定义助手。");
      // Read before creating a replacement so a locked keychain cannot orphan it.
      const previousKey = old ? await this.secrets.get(old.secretRef) : null;
      const secretRef = randomUUID();
      await this.secrets.set(secretRef, apiKey);
      const fingerprint = this.fingerprint(config, apiKey);
      const cachedTest = this.tests.get(fingerprint);
      const test =
        cachedTest && Date.now() - Date.parse(cachedTest.checkedAt) < 300000
          ? cachedTest
          : undefined;
      const changedDestination =
        !old ||
        old.baseUrl !== config.baseUrl ||
        old.model !== config.model ||
        old.protocol !== config.protocol ||
        old.vision !== config.vision;
      const profile: Stored = {
        ...config,
        id: old?.id ?? `api-${randomUUID()}`,
        secretRef,
        hasKey: true,
        revision: (old?.revision ?? 0) + (changedDestination ? 1 : 0),
        test,
      };
      try {
        if (old) await this.secrets.delete(old.secretRef);
        this.persist([
          ...this.profiles.filter((p) => p.id !== profile.id),
          profile,
        ]);
      } catch (error) {
        try {
          if (old && previousKey)
            await this.secrets.set(old.secretRef, previousKey);
        } finally {
          await this.secrets.delete(secretRef);
        }
        throw error;
      }
      return this.find(profile.id)!;
    });
  }
  async remove(id: string) {
    return this.serial(async () => {
      const old = this.profiles.find((p) => p.id === id);
      if (!old) throw Error("自定义助手已被删除，请刷新列表。");
      const key = await this.secrets.get(old.secretRef);
      await this.secrets.delete(old.secretRef);
      try {
        this.persist(this.profiles.filter((p) => p.id !== id));
      } catch (error) {
        if (key) await this.secrets.set(old.secretRef, key);
        throw error;
      }
    });
  }
  async probe(
    input: ApiAssistantDraft,
    probe: (config: ApiAssistantConfig, key: string) => Promise<ApiProbeResult>,
  ) {
    const { config, apiKey, old } = await this.resolve(input);
    const result = await probe(config, apiKey);
    this.tests.set(this.fingerprint(config, apiKey), result);
    if (this.tests.size > 60)
      this.tests.delete(this.tests.keys().next().value!);
    if (
      old &&
      !input.apiKey &&
      JSON.stringify(config) === JSON.stringify(pickConfig(old))
    ) {
      await this.serial(async () => {
        if (
          this.profiles.find((p) => p.id === old.id)?.secretRef ===
          old.secretRef
        )
          this.persist(
            this.profiles.map((p) =>
              p.id === old.id ? { ...p, test: result } : p,
            ),
          );
      });
    }
    return result;
  }
}
export function pickConfig(p: ApiAssistantConfig): ApiAssistantConfig {
  const {
    name,
    protocol,
    baseUrl,
    model,
    timeoutSeconds,
    maxTokens,
    temperature,
    vision,
    thinking,
    systemPrompt,
  } = p;
  return {
    name,
    protocol,
    baseUrl,
    model,
    timeoutSeconds,
    maxTokens,
    temperature,
    vision,
    thinking,
    systemPrompt,
  };
}
