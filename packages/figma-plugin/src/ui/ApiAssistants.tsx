import { useEffect, useRef, useState } from "react";
import {
  Plus,
  Pencil,
  Trash2,
  LoaderCircle,
  Check,
  KeyRound,
} from "lucide-react";
import {
  apiAssistantDraftSchema,
  type ApiAssistant,
  type ApiAssistantDraft,
  type ApiProbeResult,
} from "../../../shared/src/api-assistants";
import { Select } from "./Select";
import { t, serviceText } from "./i18n";

const emptyDraft = (): ApiAssistantDraft => ({
  name: "",
  protocol: "openai-chat",
  baseUrl: "",
  model: "",
  apiKey: "",
  timeoutSeconds: 90,
  maxTokens: 8192,
  vision: false,
  thinking: "default",
  systemPrompt: "",
});
function draftOf(p: ApiAssistant): ApiAssistantDraft {
  const { hasKey, revision, test, ...config } = p;
  return { ...config, apiKey: "" };
}
function ProbeResult({ result }: { result: ApiProbeResult }) {
  return (
    <div className="api-probe" role="status">
      <div>
        {[
          [t("真实回复"), result.chat],
          [t("流式输出"), result.streaming],
          [t("工具调用"), result.tools],
        ].map(([label, ok]) => (
          <span
            key={String(label)}
            className={ok ? "engine-ok" : "engine-error"}
          >
            {ok ? <Check size={12} /> : <span>–</span>}
            {label}
          </span>
        ))}
      </div>
      <small>
        {t("测试耗时 {0} 秒", (result.latencyMs / 1000).toFixed(1))}
      </small>
      {result.error && (
        <p className="settings-error">{serviceText(result.error)}</p>
      )}
    </div>
  );
}
export function ApiAssistants({
  profiles,
  busy,
  connected,
  api,
  onUpdate,
}: {
  profiles: ApiAssistant[];
  busy: boolean;
  connected: boolean;
  api: (path: string, body?: any) => Promise<any>;
  onUpdate: (value: any) => void;
}) {
  const [draft, setDraft] = useState<ApiAssistantDraft>();
  const [working, setWorking] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [probe, setProbe] = useState<ApiProbeResult>();
  const [models, setModels] = useState<string[]>([]);
  const [deleting, setDeleting] = useState<string>();
  const composing = useRef(false);
  const editedId = draft?.id;
  useEffect(() => {
    if (editedId && !profiles.some((p) => p.id === editedId)) {
      setDraft(undefined);
      setProbe(undefined);
      setModels([]);
      setError("");
      setNotice(t("助手配置已删除"));
    }
    if (deleting && !profiles.some((p) => p.id === deleting))
      setDeleting(undefined);
  }, [profiles, editedId, deleting]);
  const disabled = busy || !connected || Boolean(working);
  function edit(p?: ApiAssistant) {
    setDraft(p ? draftOf(p) : emptyDraft());
    setError("");
    setNotice("");
    setProbe(undefined);
    setModels([]);
    setDeleting(undefined);
  }
  function change<K extends keyof ApiAssistantDraft>(
    key: K,
    value: ApiAssistantDraft[K],
  ) {
    setDraft((previous) =>
      previous ? { ...previous, [key]: value } : previous,
    );
    setProbe(undefined);
    setError("");
    setNotice("");
  }
  async function command(action: "save" | "test" | "models", value = draft) {
    if (!value) return;
    const valid = apiAssistantDraftSchema.safeParse(
      action === "models"
        ? { ...value, model: value.model || "model-discovery" }
        : value,
    );
    if (!valid.success) {
      setError(
        t("请填写有效的名称、API 根地址和模型名称；名称最多 6 个字符。"),
      );
      return;
    }
    setWorking(action);
    setError("");
    setNotice("");
    try {
      const response = await api("/api/api-assistants", {
        action,
        draft: valid.data,
      });
      onUpdate({
        apiAssistants: response.apiAssistants,
        engines: response.engines,
      });
      if (action === "test") setProbe(response.result);
      if (action === "models") {
        setModels(response.result);
        setNotice(
          t("读取到 {0} 个模型；也可以手动输入。", response.result.length),
        );
      }
      if (action === "save") {
        setDraft(undefined);
        setProbe(undefined);
        setNotice(t("助手已保存，API Key 已存入系统密钥库。"));
      }
    } catch (error) {
      setError(error instanceof Error ? error.message : String(error));
    } finally {
      setWorking("");
    }
  }
  async function remove(id: string) {
    setWorking("delete");
    setError("");
    setNotice("");
    try {
      const response = await api("/api/api-assistants", {
        action: "delete",
        id,
      });
      onUpdate({
        apiAssistants: response.apiAssistants,
        engines: response.engines,
      });
      if (draft?.id === id) setDraft(undefined);
      setDeleting(undefined);
      setNotice(t("助手配置和密钥已删除，已有对话保留。"));
    } catch (error) {
      setError(error instanceof Error ? error.message : String(error));
    } finally {
      setWorking("");
    }
  }
  return (
    <section className="api-assistants" aria-label={t("自定义 API 助手")}>
      <div className="api-section-heading">
        <div>
          <h3>
            {t("自定义 API 助手")} <small>{profiles.length}</small>
          </h3>
          <p>{t("连接你自己的模型服务，无需安装 CLI。")}</p>
        </div>
        <button
          type="button"
          className="api-button"
          disabled={disabled || Boolean(draft)}
          onClick={() => edit()}
        >
          <Plus size={14} />
          {t("添加助手")}
        </button>
      </div>
      {profiles.map((p) => (
        <div className="api-assistant-card" key={p.id}>
          <div className="engine-card-heading">
            <strong>{p.name}</strong>
            <span className={p.test?.tools ? "engine-ok" : "api-neutral"}>
              {t(
                p.test?.tools
                  ? "工具可用"
                  : p.test?.chat
                    ? "对话可用"
                    : p.test
                      ? "测试失败"
                      : "未测试",
              )}
            </span>
          </div>
          <p title={p.baseUrl}>
            {p.model} · {p.baseUrl}
          </p>
          <div className="api-card-meta">
            <span>
              <KeyRound size={12} />
              {t("密钥已保存")}
            </span>
            <span>{t(p.vision ? "图片输入已启用" : "文本输入")}</span>
          </div>
          <div className="api-actions">
            <button
              type="button"
              disabled={disabled}
              onClick={() => {
                edit(p);
                void command("test", draftOf(p));
              }}
            >
              {t("测试连接")}
            </button>
            <button
              type="button"
              disabled={disabled}
              aria-label={t("编辑助手 {0}", p.name)}
              onClick={() => edit(p)}
            >
              <Pencil size={13} />
              {t("编辑")}
            </button>
            <button
              type="button"
              disabled={disabled}
              className="api-delete-button"
              aria-label={t("删除助手 {0}", p.name)}
              onClick={() => setDeleting(p.id)}
            >
              <Trash2 size={13} />
              {t("删除")}
            </button>
          </div>
          {deleting === p.id && (
            <div
              className="api-delete-confirm"
              role="group"
              aria-label={t("删除助手确认")}
            >
              <p>{t("删除「{0}」及其本地密钥？已有对话会保留。", p.name)}</p>
              <div className="api-actions">
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => setDeleting(undefined)}
                >
                  {t("取消")}
                </button>
                <button
                  type="button"
                  disabled={disabled}
                  className="api-delete-button"
                  onClick={() => void remove(p.id)}
                >
                  {t("确认删除")}
                </button>
              </div>
            </div>
          )}
        </div>
      ))}
      {draft && (
        <form
          className="api-assistant-form"
          onSubmit={(e) => {
            e.preventDefault();
            void command("save");
          }}
        >
          <div className="api-section-heading">
            <h3>{t(draft.id ? "编辑自定义助手" : "添加自定义助手")}</h3>
          </div>
          <fieldset disabled={disabled}>
            <label>
              <span className="api-field-label">
                {t("助手名称")}
                <small>{Array.from(draft.name).length}/6</small>
              </span>
              <input
                aria-label={t("助手名称")}
                required
                value={draft.name}
                autoComplete="off"
                placeholder={t("最多 6 个字符")}
                onCompositionStart={() => {
                  composing.current = true;
                }}
                onCompositionEnd={(e) => {
                  composing.current = false;
                  change(
                    "name",
                    Array.from(e.currentTarget.value).slice(0, 6).join(""),
                  );
                }}
                onChange={(e) =>
                  change(
                    "name",
                    composing.current
                      ? e.target.value
                      : Array.from(e.target.value).slice(0, 6).join(""),
                  )
                }
              />
            </label>
            <label>
              {t("接口协议")}
              <Select
                label={t("接口协议")}
                value="openai-chat"
                disabled={disabled}
                onChange={() => {}}
                options={[
                  {
                    value: "openai-chat",
                    label: "OpenAI Chat Completions",
                    description: t("兼容 DeepSeek 等模型服务"),
                  },
                ]}
              />
            </label>
            <label>
              Base URL
              <input
                aria-label="Base URL"
                type="url"
                required
                autoComplete="off"
                value={draft.baseUrl}
                placeholder="https://api.example.com/v1"
                onChange={(e) => change("baseUrl", e.target.value)}
              />
            </label>
            <small className="api-endpoint">
              POST {draft.baseUrl.replace(/\/+$/, "") || "…"}/chat/completions
            </small>
            <label>
              API Key
              <input
                aria-label="API Key"
                type="password"
                autoComplete="new-password"
                spellCheck={false}
                value={draft.apiKey || ""}
                required={!draft.id}
                placeholder={t(
                  draft.id ? "留空保留已保存的密钥" : "仅保存到本机系统密钥库",
                )}
                onChange={(e) => change("apiKey", e.target.value)}
              />
            </label>
            <label>
              {t("模型名称")}
              <input
                aria-label={t("模型名称")}
                required
                value={draft.model}
                maxLength={200}
                autoComplete="off"
                onChange={(e) => change("model", e.target.value)}
              />
            </label>
            <button
              type="button"
              className="api-button"
              onClick={() => void command("models")}
            >
              {t("读取模型列表")}
            </button>
            {models.length > 0 && (
              <Select
                label={t("可用模型")}
                value={models.includes(draft.model) ? draft.model : ""}
                onChange={(value) => change("model", value)}
                options={models.map((model) => ({
                  value: model,
                  label: model,
                }))}
              />
            )}
            <details className="api-advanced">
              <summary>{t("高级配置")}</summary>
              <div className="api-field-grid">
                <label>
                  {t("超时秒数")}
                  <input
                    type="number"
                    min={10}
                    max={300}
                    value={draft.timeoutSeconds}
                    onChange={(e) =>
                      change("timeoutSeconds", Number(e.target.value))
                    }
                  />
                </label>
                <label>
                  {t("最大输出 Token")}
                  <input
                    type="number"
                    min={256}
                    max={32768}
                    value={draft.maxTokens}
                    onChange={(e) =>
                      change("maxTokens", Number(e.target.value))
                    }
                  />
                </label>
              </div>
              <label>
                {t("Temperature（可选）")}
                <input
                  type="number"
                  min={0}
                  max={2}
                  step={0.1}
                  value={draft.temperature ?? ""}
                  onChange={(e) =>
                    change(
                      "temperature",
                      e.target.value === ""
                        ? undefined
                        : Number(e.target.value),
                    )
                  }
                />
              </label>
              <label className="api-checkbox">
                <input
                  type="checkbox"
                  checked={draft.vision}
                  onChange={(e) => change("vision", e.target.checked)}
                />
                {t("模型支持图片输入")}
              </label>
              <label className="api-checkbox">
                <input
                  type="checkbox"
                  checked={draft.thinking === "disabled"}
                  onChange={(e) =>
                    change(
                      "thinking",
                      e.target.checked ? "disabled" : "default",
                    )
                  }
                />
                {t("关闭 DeepSeek 思考模式（其他服务勿勾选）")}
              </label>
              <label>
                {t("附加设计偏好（可选）")}
                <textarea
                  rows={3}
                  maxLength={4000}
                  value={draft.systemPrompt}
                  onChange={(e) => change("systemPrompt", e.target.value)}
                />
              </label>
            </details>
          </fieldset>
          <p className="settings-note">
            {t(
              "测试会进行少量真实 API 调用。工具测试通过后可生成到 Figma；图片能力需由你确认。",
            )}
          </p>
          {probe && <ProbeResult result={probe} />}
          <div className="api-actions">
            <button
              type="button"
              disabled={disabled}
              onClick={() => {
                setDraft(undefined);
                setProbe(undefined);
                setError("");
              }}
            >
              {t("取消")}
            </button>
            <button
              type="button"
              disabled={disabled}
              onClick={() => void command("test")}
            >
              {t("测试连接")}
            </button>
            <button
              className="primary-button"
              type="submit"
              disabled={disabled}
            >
              {t("保存助手")}
            </button>
          </div>
        </form>
      )}
      {working && (
        <p className="api-working" role="status">
          <LoaderCircle size={14} className="spin" />
          {t(
            working === "test"
              ? "正在验证回复、流式输出和工具调用…"
              : "处理中…",
          )}
        </p>
      )}
      {error && (
        <p className="settings-error" role="alert">
          {serviceText(error)}
        </p>
      )}
      {notice && (
        <p className="settings-note" role="status">
          {notice}
        </p>
      )}
    </section>
  );
}
