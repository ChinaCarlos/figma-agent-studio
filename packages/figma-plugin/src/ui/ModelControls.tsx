import { useEffect, useRef, useState } from "react";
import { Brain, RefreshCw } from "lucide-react";
import {
  engineName,
  isCustomEngine,
  type EngineId,
} from "../../../shared/src/engines";
import { Select } from "./Select";
import { t, serviceText } from "./i18n";
import {
  defaultEffort,
  type ModelCatalog,
  type ModelSelection,
  type ReasoningEffort,
} from "../../../shared/src/models";

const effortLabels: Record<ReasoningEffort, string> = {
  none: "无推理",
  minimal: "最低",
  low: "低",
  medium: "中",
  high: "高",
  xhigh: "特高",
  max: "最大",
  ultra: "极高",
};

export function ModelControls({
  engine = "codex",
  name,
  revision,
  ready,
  busy,
  selection,
  activeModel,
  onChange,
  api,
}: {
  engine?: EngineId;
  name?: string;
  revision?: number;
  ready: boolean;
  busy: boolean;
  selection: ModelSelection;
  activeModel?: ModelSelection;
  onChange: (value: ModelSelection) => void;
  api: (path: string, body?: any) => Promise<any>;
}) {
  const [catalog, setCatalog] = useState<ModelCatalog>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const request = useRef(0);
  const apiRef = useRef(api);
  apiRef.current = api;
  async function refresh(force = false) {
    const id = ++request.current;
    setLoading(true);
    setError("");
    try {
      const result = await apiRef.current(
        `/api/models?engine=${engine}`,
        force ? {} : undefined,
      );
      if (request.current === id) setCatalog(result);
    } catch (error) {
      if (request.current === id)
        setError(error instanceof Error ? error.message : String(error));
    } finally {
      if (request.current === id) setLoading(false);
    }
  }
  useEffect(() => {
    setCatalog(undefined);
    setError("");
    if (ready) void refresh();
    else setLoading(false);
    return () => {
      request.current++;
    };
  }, [ready, engine, revision]);
  const current = activeModel ?? selection;
  const modelId = current.model ?? catalog?.defaultModel;
  const model = catalog?.models.find((item) => item.model === modelId);
  const effort =
    current.effort ??
    (model && catalog ? defaultEffort(catalog, model) : undefined);
  const disabled = !ready || busy || loading || !catalog;
  const modelOptions = [
    {
      value: "__cli_default__",
      label: t(isCustomEngine(engine) ? "跟随助手配置" : "跟随 CLI 配置"),
      description: catalog?.defaultModel,
    },
    ...(catalog?.models.map((item) => ({
      value: item.model,
      label: item.displayName,
      description: item.configuredOnly ? t("来自 CLI 配置") : item.model,
    })) ?? []),
  ];
  if (current.model && !model)
    modelOptions.push({
      value: current.model,
      label: current.model,
      description: t("所选模型已不可用，请刷新模型列表并重新选择。"),
    });
  const effortOptions = [
    {
      value: "default",
      label: t("默认强度"),
      description: t("优先使用 CLI 配置，否则使用模型默认值。"),
    },
    ...(model?.efforts.map((value) => ({
      value,
      label: t(effortLabels[value]),
      description: value,
    })) ?? []),
  ];
  if (current.effort && !model?.efforts.includes(current.effort))
    effortOptions.push({
      value: current.effort,
      label: t(effortLabels[current.effort]),
      description: t("当前模型不支持所选推理强度，请重新选择。"),
    });
  return (
    <div
      className="model-controls"
      role="group"
      aria-label={t("模型与推理强度")}
    >
      <div
        className="model-choice"
        title={
          busy
            ? t("任务执行中，完成或停止后可切换。")
            : t(
                isCustomEngine(engine)
                  ? "使用该自定义助手保存的模型配置。"
                  : "通过所选 CLI 切换，下一轮生效并保留会话上下文。",
              )
        }
      >
        <Select
          compact
          label={t("{0} 模型", name ?? engineName(engine))}
          value={current.model ?? "__cli_default__"}
          valueLabel={
            model?.displayName ??
            modelId ??
            (loading
              ? t("读取模型…")
              : t(isCustomEngine(engine) ? "默认模型" : "CLI 默认"))
          }
          options={modelOptions}
          disabled={disabled}
          onChange={(value) => {
            const id = value === "__cli_default__" ? undefined : value;
            const next = catalog?.models.find(
              (item) => item.model === (id ?? catalog.defaultModel),
            );
            onChange({
              model: id,
              effort:
                selection.effort && next?.efforts.includes(selection.effort)
                  ? selection.effort
                  : undefined,
            });
          }}
        />
      </div>
      {Boolean(model?.efforts.length) && (
        <div className="effort-choice" title={t("推理强度")}>
          <Select
            compact
            label={t("推理强度")}
            value={current.effort ?? "default"}
            valueLabel={effort ? t(effortLabels[effort]) : t("默认")}
            icon={<Brain size={12} aria-hidden="true" />}
            options={effortOptions}
            disabled={disabled || !model}
            onChange={(value) =>
              onChange({
                ...selection,
                effort:
                  value === "default" ? undefined : (value as ReasoningEffort),
              })
            }
          />
        </div>
      )}
      <button
        type="button"
        className={`icon-button model-refresh ${error ? "has-error" : ""}`}
        aria-label={t(
          error
            ? "重试读取模型"
            : isCustomEngine(engine)
              ? "刷新助手模型配置"
              : "刷新 CLI 模型与配置",
        )}
        title={
          error
            ? serviceText(error)
            : t(
                isCustomEngine(engine)
                  ? "刷新助手模型配置"
                  : "刷新 CLI 模型与配置",
              )
        }
        disabled={!ready || busy || loading}
        onClick={() => void refresh(true)}
      >
        <RefreshCw size={12} className={loading ? "spin" : undefined} />
      </button>
      <span className="sr-only" role="status">
        {loading ? t("读取模型…") : error ? serviceText(error) : ""}
      </span>
    </div>
  );
}
