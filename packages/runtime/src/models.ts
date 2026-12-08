import {
  reasoningEffortSchema,
  type CliModel,
  type ModelCatalog,
} from "../../shared/src/models.js";

type Rpc = { call(method: string, params: any): Promise<any> };

// Ask the installed CLI. Never read an HTTP provider endpoint or return its config.
export async function readModelCatalog(
  agent: Rpc,
  cwd: string,
): Promise<ModelCatalog> {
  const models: CliModel[] = [];
  const cursors = new Set<string>();
  let cursor: string | undefined;
  let catalogDefault: string | undefined;
  do {
    const page = await agent.call("model/list", {
      limit: 100,
      includeHidden: false,
      ...(cursor ? { cursor } : {}),
    });
    if (!Array.isArray(page.data))
      throw new Error("Codex CLI 返回了无效的模型列表。");
    for (const item of page.data) {
      if (item.hidden || typeof item.model !== "string" || !item.model)
        continue;
      const efforts = (
        Array.isArray(item.supportedReasoningEfforts)
          ? item.supportedReasoningEfforts
          : []
      )
        .map((value: any) =>
          reasoningEffortSchema.safeParse(value.reasoningEffort),
        )
        .filter((value: any) => value.success)
        .map((value: any) => value.data) as CliModel["efforts"];
      const parsedDefault = reasoningEffortSchema.safeParse(
        item.defaultReasoningEffort,
      );
      if (!models.some((m) => m.model === item.model))
        models.push({
          model: item.model,
          displayName:
            typeof item.displayName === "string"
              ? item.displayName
              : item.model,
          efforts: [...new Set(efforts)],
          defaultEffort:
            parsedDefault.success && efforts.includes(parsedDefault.data)
              ? parsedDefault.data
              : undefined,
        });
      if (item.isDefault) catalogDefault = item.model;
    }
    cursor = page.nextCursor || undefined;
    if (cursor) {
      if (
        typeof cursor !== "string" ||
        cursors.has(cursor) ||
        cursors.size >= 100
      )
        throw new Error("Codex CLI 模型分页异常，请更新 CLI 后重试。");
      cursors.add(cursor);
    }
  } while (cursor);
  const response = await agent.call("config/read", {
    includeLayers: false,
    cwd,
  });
  const configuredModel = response.config?.model;
  const parsedEffort = reasoningEffortSchema.safeParse(
    response.config?.model_reasoning_effort,
  );
  const configuredEffort = parsedEffort.success ? parsedEffort.data : undefined;
  const defaultModel =
    typeof configuredModel === "string" && configuredModel
      ? configuredModel
      : catalogDefault;
  if (!defaultModel)
    throw new Error("Codex CLI 未提供默认模型，请先配置 CLI。");
  // Custom providers may configure a model absent from the CLI's built-in catalog.
  // Retain that exact ID without inventing a set of supported reasoning levels.
  if (!models.some((m) => m.model === defaultModel))
    models.unshift({
      model: defaultModel,
      displayName: defaultModel,
      configuredOnly: true,
      efforts: configuredEffort ? [configuredEffort] : [],
      defaultEffort: configuredEffort,
    });
  return { models, defaultModel, configuredEffort };
}

export class ModelCatalogCache {
  private cached?: { value: ModelCatalog; time: number };
  private pending?: Promise<ModelCatalog>;
  constructor(
    private read: () => Promise<ModelCatalog>,
    private ttl = 300000,
  ) {}
  get(force = false): Promise<ModelCatalog> {
    if (this.pending) return this.pending;
    if (!force && this.cached && Date.now() - this.cached.time < this.ttl)
      return Promise.resolve(this.cached.value);
    this.pending = this.read()
      .then((value) => {
        this.cached = { value, time: Date.now() };
        return value;
      })
      .finally(() => {
        this.pending = undefined;
      });
    return this.pending;
  }
}
