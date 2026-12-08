import { z } from "zod/v3";

export const reasoningEffortSchema = z.enum([
  "none",
  "minimal",
  "low",
  "medium",
  "high",
  "xhigh",
  "max",
  "ultra",
]);
export type ReasoningEffort = z.infer<typeof reasoningEffortSchema>;
export const modelSelectionSchema = z
  .object({
    model: z.string().trim().min(1).max(200).optional(),
    effort: reasoningEffortSchema.optional(),
  })
  .strict();
export type ModelSelection = z.infer<typeof modelSelectionSchema>;
export type CliModel = {
  model: string;
  displayName: string;
  efforts: ReasoningEffort[];
  defaultEffort?: ReasoningEffort;
  configuredOnly?: boolean;
};
export type ModelCatalog = {
  models: CliModel[];
  defaultModel: string;
  configuredEffort?: ReasoningEffort;
};

export function savedModelSelection(value: unknown): ModelSelection {
  const result = modelSelectionSchema.safeParse(value);
  return result.success ? result.data : {};
}

export function defaultEffort(catalog: ModelCatalog, model: CliModel) {
  const configured = catalog.configuredEffort;
  return configured &&
    (model.configuredOnly || model.efforts.includes(configured))
    ? configured
    : model.defaultEffort;
}

// Reject stale explicit choices instead of silently sending a different model.
export function resolveModelSelection(
  catalog: ModelCatalog,
  selection: ModelSelection,
) {
  const id = selection.model ?? catalog.defaultModel;
  const model = catalog.models.find((item) => item.model === id);
  if (!model) throw new Error("所选模型已不可用，请刷新模型列表并重新选择。");
  if (selection.effort && !model.efforts.includes(selection.effort))
    throw new Error("当前模型不支持所选推理强度，请重新选择。");
  return {
    model: id,
    effort: selection.effort ?? defaultEffort(catalog, model),
  };
}
