import { z } from "zod";

export const skillSourceInput = z.object({
  url: z.string().trim().min(1).max(300),
  ref: z.string().trim().max(200).default(""),
  subdir: z.string().trim().max(400).default(""),
});
export type SkillSourceInput = z.infer<typeof skillSourceInput>;
export type SkillJob = {
  action: "index" | "download";
  message: string;
  completed: number;
  total: number;
};
export type SkillSourceView = SkillSourceInput & {
  id: string;
  enabled: boolean;
  indexedAt?: string;
  skillCount: number;
  cachedCount: number;
  repositories: { url: string; revision: string }[];
  warnings: string[];
  error?: string;
  job?: SkillJob;
};
export type SkillLibraryState = {
  sources: SkillSourceView[];
  total: number;
  cached: number;
};
export type SkillInfo = {
  id: string;
  sourceId: string;
  name: string;
  description: string;
  repository: string;
  revision: string;
  path: string;
  cached: boolean;
};
export const skillCommandSchema = z.discriminatedUnion("action", [
  skillSourceInput.extend({ action: z.literal("add") }),
  z.object({ action: z.literal("index"), sourceId: z.string() }),
  z.object({
    action: z.literal("download"),
    sourceId: z.string(),
    skillId: z.string().optional(),
  }),
  z.object({
    action: z.literal("enable"),
    sourceId: z.string(),
    enabled: z.boolean(),
  }),
  z.object({ action: z.literal("remove"), sourceId: z.string() }),
]);
