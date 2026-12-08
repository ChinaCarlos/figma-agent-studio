import { z } from "zod/v3";
import { modelSelectionSchema } from "./models.js";

export const cliEngineIdSchema = z.enum(["codex", "claude-code", "cursor"]);
export type CliEngineId = z.infer<typeof cliEngineIdSchema>;
export const customAssistantIdSchema = z
  .string()
  .regex(/^api-[0-9a-f-]{36}$/) as z.ZodType<`api-${string}`>;
export const engineIdSchema = z.union([
  cliEngineIdSchema,
  customAssistantIdSchema,
]);
export type EngineId = z.infer<typeof engineIdSchema>;
export const ENGINE_NAMES: Record<CliEngineId, string> = {
  codex: "Codex",
  "claude-code": "Claude Code",
  cursor: "Cursor",
};
export function isCustomEngine(id: EngineId): id is `api-${string}` {
  return id.startsWith("api-");
}
export function engineName(
  id: EngineId,
  profiles: { id: string; name: string }[] = [],
  fallback?: string,
) {
  return isCustomEngine(id)
    ? (profiles.find((p) => p.id === id)?.name ?? fallback ?? "Custom API")
    : ENGINE_NAMES[id];
}
export const enginePreferencesSchema = z.object({
  defaultEngine: engineIdSchema.default("codex"),
  selections: z.record(engineIdSchema, modelSelectionSchema).default({}),
});
export type EnginePreferences = z.infer<typeof enginePreferencesSchema>;
export function savedEnginePreferences(value: unknown): EnginePreferences {
  const parsed = enginePreferencesSchema.safeParse(value);
  return parsed.success
    ? parsed.data
    : { defaultEngine: "codex", selections: {} };
}
export function reconcileEnginePreferences(
  preferences: EnginePreferences,
  profiles: { id: string }[] | undefined,
): EnginePreferences {
  // An unreceived server snapshot cannot establish that a profile was deleted.
  if (!profiles) return preferences;
  const ids = new Set(profiles.map((p) => p.id));
  const removed = (id: EngineId) => isCustomEngine(id) && !ids.has(id);
  const defaultEngine = removed(preferences.defaultEngine)
    ? "codex"
    : preferences.defaultEngine;
  const selections = Object.fromEntries(
    Object.entries(preferences.selections).filter(
      ([id]) => !removed(id as EngineId),
    ),
  );
  return defaultEngine === preferences.defaultEngine &&
    Object.keys(selections).length ===
      Object.keys(preferences.selections).length
    ? preferences
    : { defaultEngine, selections };
}
export type EngineStatus = {
  id: EngineId;
  name: string;
  status: "checking" | "available" | "missing" | "error";
  auth: "unknown" | "authenticated" | "required";
  version?: string;
  binary: string;
  message?: string;
};
export type EngineSettings = { binaries: Partial<Record<CliEngineId, string>> };
export const engineSettingsSchema = z
  .object({
    binaries: z
      .object({
        codex: z.string().max(1000).optional(),
        "claude-code": z.string().max(1000).optional(),
        cursor: z.string().max(1000).optional(),
      })
      .strict(),
  })
  .strict();
