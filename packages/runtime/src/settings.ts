import {
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  renameSync,
  rmSync,
} from "node:fs";
import { dirname, join } from "node:path";
import { randomUUID } from "node:crypto";
import { z } from "zod/v3";
import {
  preferencesSchema,
  preferencesPatchSchema,
  mergePreferences,
  type SettingsSnapshot,
} from "../../shared/src/settings.js";
import {
  engineSettingsSchema,
  customAssistantIdSchema,
  reconcileEnginePreferences,
} from "../../shared/src/engines.js";
import { apiAssistantConfigSchema } from "../../shared/src/api-assistants.js";
import {
  updateCacheSchema,
  updateNoticeSchema,
} from "../../shared/src/updates.js";

const storedAssistantSchema = apiAssistantConfigSchema
  .extend({
    id: customAssistantIdSchema,
    hasKey: z.literal(true),
    revision: z.number().int().positive(),
    secretRef: z.string().uuid(),
    test: z
      .object({
        checkedAt: z.string(),
        chat: z.boolean(),
        streaming: z.boolean(),
        tools: z.boolean(),
        latencyMs: z.number().nonnegative(),
        error: z.string().optional(),
      })
      .strict()
      .optional(),
  })
  .strict();
const documentSchema = z
  .object({
    version: z.literal(1).default(1),
    revision: z.number().int().nonnegative().default(0),
    preferences: z.preprocess((value) => {
      if (!value || typeof value !== "object" || Array.isArray(value))
        return value;
      // Former task switches are not preferences. In particular an old default
      // of "visual" must not force every new task to draw a polished design.
      const { mode, outputStyle, ...kept } = value as Record<string, unknown>;
      return kept;
    }, preferencesSchema.default({})),
    engines: engineSettingsSchema.default({ binaries: {} }),
    apiAssistants: z.array(storedAssistantSchema).max(30).default([]),
    updates: updateCacheSchema.optional(),
    updateNotice: updateNoticeSchema.optional(),
  })
  .strict();
type SettingsDocument = z.infer<typeof documentSchema>;
export type StoredAssistant = z.infer<typeof storedAssistantSchema>;

/** One synchronous owner per Runtime; every write preserves unrelated sections. */
export class SettingsStore {
  readonly file: string;
  private value: SettingsDocument;
  onChange: () => void = () => {};
  constructor(root: string) {
    this.file = join(root, "settings.json");
    if (existsSync(this.file)) {
      try {
        this.value = documentSchema.parse(
          JSON.parse(readFileSync(this.file, "utf8")),
        );
      } catch {
        throw Error(
          "settings.json 格式无效，请修正配置文件后重启；原文件已保留。",
        );
      }
    } else {
      this.value = documentSchema.parse({});
      this.persist(this.value);
    }
  }
  private persist(next: SettingsDocument) {
    mkdirSync(dirname(this.file), { recursive: true });
    const temporary = `${this.file}.${randomUUID()}.tmp`;
    try {
      writeFileSync(temporary, JSON.stringify(next, null, 2) + "\n", {
        mode: 0o600,
        flag: "wx",
      });
      renameSync(temporary, this.file);
    } catch {
      rmSync(temporary, { force: true });
      throw Error("无法保存 settings.json，请检查本地服务目录的写入权限。");
    }
  }
  read<K extends keyof SettingsDocument>(section: K): SettingsDocument[K] {
    return structuredClone(this.value[section]);
  }
  update<
    K extends
      "engines" | "apiAssistants" | "preferences" | "updates" | "updateNotice",
  >(section: K, value: SettingsDocument[K]) {
    const next = documentSchema.parse({
      ...this.value,
      [section]: value,
      revision: this.value.revision + 1,
    });
    next.preferences.engines = reconcileEnginePreferences(
      next.preferences.engines,
      next.apiAssistants,
    );
    this.persist(next);
    this.value = next;
    this.onChange();
    return this.snapshot();
  }
  patch(input: unknown) {
    return this.update(
      "preferences",
      mergePreferences(
        this.value.preferences,
        preferencesPatchSchema.parse(input),
      ),
    );
  }
  snapshot(): SettingsSnapshot {
    return {
      revision: this.value.revision,
      preferences: this.read("preferences"),
    };
  }
}
