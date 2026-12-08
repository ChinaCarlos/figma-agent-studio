import { z } from "zod/v3";
import { modelSelectionSchema } from "./models.js";

export const engineIdSchema = z.enum(["codex", "claude-code", "cursor"]);
export type EngineId = z.infer<typeof engineIdSchema>;
export const ENGINE_NAMES: Record<EngineId, string> = {
  codex: "Codex",
  "claude-code": "Claude Code",
  cursor: "Cursor",
};
export const enginePreferencesSchema = z.object({
  defaultEngine: engineIdSchema.default("codex"),
  selections: z
    .object({
      codex: modelSelectionSchema.optional(),
      "claude-code": modelSelectionSchema.optional(),
      cursor: modelSelectionSchema.optional(),
    })
    .default({}),
});
export type EnginePreferences = z.infer<typeof enginePreferencesSchema>;
export function savedEnginePreferences(value: unknown): EnginePreferences {
  const parsed = enginePreferencesSchema.safeParse(value);
  return parsed.success
    ? parsed.data
    : { defaultEngine: "codex", selections: {} };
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
export type EngineSettings = { binaries: Partial<Record<EngineId, string>> };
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
