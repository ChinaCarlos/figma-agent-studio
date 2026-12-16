import React, { useState, useEffect, type ReactNode } from "react";
import {
  Monitor,
  AlertCircle,
  LoaderCircle,
  CheckCircle2,
  FileCode2,
  RotateCcw,
  Smartphone,
  Copy,
  ExternalLink,
  Power,
  Server,
  Search,
  X,
  RefreshCw,
  Check,
  Download,
  Palette,
  ChevronDown,
} from "lucide-react";
import config from "../../../../bridge.config.json";
import {
  type PreviewSettings,
  type Project,
  type Service,
  type PreviewList,
  type Choice,
} from "../../../shared/src/preview";
import * as Popover from "@radix-ui/react-popover";
import type { OutputStyle } from "../../../shared/src/generation";
import {
  previewReport,
  type PreviewReport,
} from "../../../shared/src/preview-report";
import { stepLabel, screenActions, reportTitle } from "./activity-labels";
import { copyText } from "./clipboard";
import { t, serviceText } from "./i18n";
import type { Run } from "../../../shared/src/index";
import { Modal } from "./Modal";
import { Select } from "./Select";
import "./preview.css";

type Call = (params: Record<string, unknown>) => Promise<any>;

const choices = (map: Record<string, string>) =>
  Object.entries(map).map(([value, label]) => ({ value, label: t(label) }));
const scenes = { auto: "自动识别", op: "OP", h5: "H5", "app-h5": "App H5" };
const devices = {
  auto: "跟随设计稿",
  desktop: "桌面",
  mobile: "手机",
  tablet: "平板",
};
function Icon({
  title,
  on,
  children,
  disabled = false,
  cls = "",
}: {
  title: string;
  on: () => void;
  children: ReactNode;
  disabled?: boolean;
  cls?: string;
}) {
  return (
    <button
      type="button"
      className={"icon-button " + cls}
      title={title}
      aria-label={title}
      onClick={on}
      disabled={disabled}
    >
      {children}
    </button>
  );
}
export function PreviewSettingsPanel({
  prefs,
  change,
  call,
}: {
  prefs: PreviewSettings;
  change: (p: Partial<PreviewSettings>) => void;
  call: Call;
}) {
  const [portMode, setPortMode] = useState(prefs.portMode);
  useEffect(() => setPortMode(prefs.portMode), [prefs.portMode]);
  const [port, setPort] = useState(
      String(prefs.customPort ?? config.previewPort),
    ),
    [hint, setHint] = useState("");
  useEffect(
    () => setPort(String(prefs.customPort ?? config.previewPort)),
    [prefs.customPort],
  );
  function line(title: string, el: ReactNode) {
    return (
      <div className="pv-setting">
        <span>{t(title)}</span>
        {el}
      </div>
    );
  }
  function toggle(key: keyof PreviewSettings, title: string) {
    return line(
      title,
      <button
        className="pv-toggle"
        role="switch"
        aria-checked={!!prefs[key]}
        aria-label={t(title)}
        onClick={() => change({ [key]: !prefs[key] })}
      >
        <i />
      </button>,
    );
  }
  function pick(
    key: keyof PreviewSettings,
    title: string,
    map: Record<string, string>,
  ) {
    return line(
      title,
      <Select
        compact
        label={t(title)}
        options={choices(map)}
        value={key === "portMode" ? portMode : String(prefs[key])}
        onChange={(value) => {
          if (key === "portMode") {
            setHint("");
            setPortMode(value as PreviewSettings["portMode"]);
            if (value === "custom") return;
          }
          change({
            [key]: typeof prefs[key] === "number" ? Number(value) : value,
          });
        }}
      />,
    );
  }
  return (
    <div className="pv-settings">
      <div className="pv-intro">
        <span>
          <Monitor size={18} />
        </span>
        <div>
          <b>{t("交互预览")}</b>
          <p>{t("在设计稿之外生成可操作的本地网页。")}</p>
        </div>
      </div>
      {toggle("enabled", "自动生成 HTML 预览")}
      {pick("openMode", "预览方式", { browser: "浏览器", generate: "仅生成" })}
      {pick("scene", "页面类型", scenes)}
      {pick("device", "默认设备", devices)}
      {toggle("mockEnabled", "生成模拟数据")}
      {toggle("liveUpdate", "实时更新")}
      {toggle("historyEnabled", "保留历史版本")}
      {prefs.historyEnabled &&
        pick("historyLimit", "版本数量", { "5": "5", "10": "10", "20": "20" })}
      <h4>{t("服务配置")}</h4>
      {pick("portMode", "端口模式", { auto: "自动分配", custom: "自定义" })}
      {portMode === "custom" &&
        line(
          "服务端口",
          <div className="pv-row">
            <input
              aria-label={t("服务端口")}
              className="pv-port"
              type="number"
              min={1024}
              max={65535}
              value={port}
              onChange={(e) => {
                setHint("");
                setPort(e.target.value);
              }}
            />
            <button
              className="pv-btn"
              onClick={async () => {
                try {
                  await call({ action: "port", port: Number(port) });
                  change({ portMode: "custom", customPort: Number(port) });
                  setHint(t("端口可用"));
                } catch {
                  setHint(t("端口无效或已占用"));
                }
              }}
            >
              {t("检测并应用")}
            </button>
          </div>,
        )}
      {portMode === "custom" && hint && <small role="status">{hint}</small>}
      {line(
        "空闲自动回收",
        <Select
          compact
          label={t("空闲自动回收")}
          options={[5, 10, 15, 30, 60, 0].map((n) => ({
            value: String(n),
            label: n ? t("{0} 分钟", n) : t("永不"),
          }))}
          value={String(prefs.idleTimeoutMinutes)}
          onChange={(v) => change({ idleTimeoutMinutes: Number(v) })}
        />,
      )}
    </div>
  );
}

export function PreviewChoice({
  output,
  choose,
  value,
  onChange,
  scene,
  changeScene,
  enabled,
  disabled,
  hasProject,
  plan,
}: {
  output: OutputStyle;
  choose: (v: OutputStyle) => void;
  value: Choice;
  onChange: (value: Choice) => void;
  scene: string;
  changeScene: (scene: PreviewSettings["scene"]) => void;
  enabled: boolean;
  disabled: boolean;
  hasProject: boolean;
  plan: boolean;
}) {
  const [show, toggle] = useState(false);
  const checked = value === "inherit" ? enabled : value !== "off";
  const options = [
    {
      id: "visual",
      label: t("彩色 UI"),
      description: t("配色、图标与视觉层级"),
    },
    {
      id: "wireframe",
      label: t("纯原型"),
      description: t("灰度结构与交互流程"),
    },
  ] as const;
  const label = options.find((o) => o.id === output)!.label;
  return (
    <Popover.Root open={show} onOpenChange={toggle}>
      <Popover.Trigger
        disabled={disabled}
        className="select-trigger compact pv-choice"
        aria-label={t("生成效果") + " · " + label + (checked ? " + HTML" : "")}
      >
        <Palette size={14} />
        <span>{label}</span>
        {checked && <em>HTML</em>}
        <ChevronDown size={12} />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          side="top"
          sideOffset={5}
          align="start"
          collisionPadding={9}
          className="select-content select-options pv-picker"
          aria-label={t("生成效果")}
        >
          <div role="radiogroup" aria-label={t("生成效果")}>
            {options.map((o) => (
              <button
                type="button"
                className="select-option"
                key={o.id}
                role="radio"
                aria-checked={o.id === output}
                data-state={o.id === output ? "checked" : "unchecked"}
                onClick={() => {
                  choose(o.id);
                  toggle(false);
                }}
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
                    e.preventDefault();
                    choose(o.id === "visual" ? "wireframe" : "visual");
                    (
                      e.currentTarget.parentElement!.children[
                        o.id === "visual" ? 1 : 0
                      ] as HTMLElement
                    ).focus();
                  }
                }}
              >
                <span className="select-option-copy">
                  {o.label}
                  <small>{o.description}</small>
                </span>
                {o.id === output && <Check size={14} />}
              </button>
            ))}
          </div>
          <div className="pv-divider" />
          <button
            className="pv-preview-switch"
            type="button"
            role="switch"
            aria-checked={checked}
            aria-label={t("生成 HTML 预览")}
            onClick={() => onChange(checked ? "off" : "on")}
          >
            <span>{t("生成 HTML 预览")}</span>
            <span className="pv-toggle" data-checked={checked}>
              <i />
            </span>
          </button>
          <div className="pv-hint">
            <span>
              {plan
                ? t("仅规划时不生成网页")
                : value === "inherit"
                  ? t("跟随全局设置")
                  : t("仅本次生效")}
            </span>
            {value !== "inherit" && (
              <button onClick={() => onChange("inherit")}>{t("重置")}</button>
            )}
          </div>
          {checked && (
            <div className="pv-details">
              <Select
                compact
                label={t("页面类型")}
                value={scene}
                options={choices(scenes)}
                onChange={(v) => changeScene(v as PreviewSettings["scene"])}
              />
              {hasProject && (
                <label>
                  <input
                    type="checkbox"
                    checked={value === "only"}
                    onChange={(e) => onChange(e.target.checked ? "only" : "on")}
                  />
                  {t("仅修改预览")}
                </label>
              )}
            </div>
          )}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
function Title({ text, close }: { text: string; close: () => void }) {
  return (
    <div className="pv-row">
      <b className="pv-grow">{text}</b>
      <Icon title={t("关闭")} on={close}>
        <X size={16} />
      </Icon>
    </div>
  );
}
export function ServiceButton({
  services,
  disabled,
  open,
}: {
  services: Service[];
  disabled: boolean;
  open: () => void;
}) {
  return (
    <Icon
      title={t("预览服务管理") + " · " + services.length}
      disabled={disabled}
      cls={"pv-hub " + (services.length ? "pv-active" : "")}
      on={open}
    >
      <Server size={16} />
      {services.length > 0 && <sup>{services.length}</sup>}
    </Icon>
  );
}
export function Services({
  data,
  open,
  close,
  launch,
  select,
  settings,
  timeout,
  call,
  refresh,
}: {
  data: PreviewList;
  open: boolean;
  close: () => void;
  launch: (id: string) => void;
  select: (id: string) => void;
  settings: () => void;
  timeout: number;
  call: Call;
  refresh: () => void;
}) {
  const [filter, setFilter] = useState(""),
    [confirm, setConfirm] = useState(false),
    [busy, setBusy] = useState(""),
    [note, setNote] = useState("");
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!open) return;
    setConfirm(false);
    setFilter("");
    setNote("");
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 10000);
    return () => clearInterval(id);
  }, [open]);
  async function stop(i?: Service) {
    setBusy(i?.id ?? "all");
    try {
      await call(
        i
          ? { action: "stop", sessionId: i.sessionId, instance: i.id }
          : { action: "stopAll" },
      );
      setConfirm(false);
    } catch (e) {
      setNote(String(e));
    } finally {
      setBusy("");
    }
  }
  const entries = data.services.flatMap((i) => {
    const p = data.projects.find((p) => p.sessionId === i.sessionId);
    return p && p.title.toLowerCase().includes(filter.trim().toLowerCase())
      ? [{ i, p }]
      : [];
  });
  return (
    <Modal
      open={open}
      className="pv-modal"
      label={t("预览服务管理")}
      onClose={close}
      busy={!!busy}
    >
      <Title
        text={t("预览服务管理") + " · " + data.services.length}
        close={close}
      />
      {data.services.length > 0 ? (
        <>
          <div className="pv-find">
            <Search size={15} />
            <input
              placeholder={t("搜索服务名称")}
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
            />
            <Icon title={t("刷新")} on={refresh}>
              <RefreshCw size={14} />
            </Icon>
          </div>
          <section className="pv-items">
            {entries.map(({ i, p }) => {
              const idle = now - i.last >= 300000;
              const expires =
                i.expires === null ? 0 : Math.ceil((i.expires - now) / 60000);
              return (
                <article key={i.id}>
                  <div className="pv-row">
                    {p.scene === "op" ? (
                      <Monitor size={16} />
                    ) : (
                      <Smartphone size={16} />
                    )}
                    <button
                      className="pv-grow"
                      title={p.title}
                      onClick={() => select(p.sessionId)}
                    >
                      {p.title}
                    </button>
                    <span className={idle ? "pv-idle" : "pv-ok"}>
                      ● {idle ? t("空闲") : t("运行中")}
                    </span>
                  </div>
                  <small>
                    {t(scenes[p.scene])} · {t("当前 v{0}", p.version)} ·{" "}
                    {t("{0} 个连接", i.connections)} ·{" "}
                    {idle && i.expires
                      ? t("{0} 分钟后关闭", Math.max(0, expires))
                      : t(
                          "已运行 {0} 分钟",
                          Math.max(0, Math.floor((now - i.started) / 60000)),
                        )}
                  </small>
                  <div className="pv-row">
                    <PreviewAddress key={i.url} url={i.url} />
                    <Icon
                      title={t("浏览器预览")}
                      on={() => launch(i.sessionId)}
                    >
                      <ExternalLink size={14} />
                    </Icon>
                    <Icon
                      title={t("关闭服务")}
                      disabled={!!busy}
                      cls="pv-danger"
                      on={() => void stop(i)}
                    >
                      <Power size={15} />
                    </Icon>
                  </div>
                </article>
              );
            })}
            {!entries.length && <p>{t("暂无数据")}</p>}
          </section>
          {confirm ? (
            <>
              <b>{t("关闭全部预览服务？")}</b>
              <small>
                {t("已打开的网页将停止访问，已保存的原型和对话会保留。")}
              </small>
              <div className="pv-row">
                <button className="pv-btn" onClick={() => setConfirm(false)}>
                  {t("取消")}
                </button>
                <button
                  className="pv-btn pv-red"
                  disabled={!!busy}
                  onClick={() => void stop()}
                >
                  {t("全部关闭")}
                </button>
              </div>
            </>
          ) : (
            <div className="pv-row">
              <small className="pv-grow">
                {t("空闲自动回收")} ·{" "}
                {timeout ? t("{0} 分钟", timeout) : t("永不")}
              </small>
              <button
                className="pv-btn pv-danger"
                onClick={() => setConfirm(true)}
              >
                {t("关闭全部服务")}
              </button>
            </div>
          )}
        </>
      ) : (
        <div className="pv-empty">
          <span>
            <Server size={24} />
          </span>
          <b>{t("暂无运行中的预览服务")}</b>
          <p>{t("在生成原型时开启交互预览，或从历史对话重新启动。")}</p>
          <button className="pv-btn" onClick={settings}>
            {t("前往预览设置")}
          </button>
        </div>
      )}
      {note && <small role="status">{note}</small>}
    </Modal>
  );
}
function PreviewAddress({ url }: { url: string }) {
  const [feedback, setFeedback] = useState("");
  useEffect(() => {
    if (!feedback) return;
    const timer = setTimeout(() => setFeedback(""), 2500);
    return () => clearTimeout(timer);
  }, [feedback]);
  return (
    <div className="pv-address">
      <code dir="ltr" aria-label={t("预览地址")}>
        {url}
      </code>
      <button
        className="pv-copy"
        aria-label={t("复制地址")}
        title={t("复制地址")}
        onClick={async () => {
          const ok = await copyText(url);
          setFeedback(ok ? "ok" : "error");
        }}
      >
        {feedback === "ok" ? <Check size={14} /> : <Copy size={14} />}
        <span role="status">
          {feedback === "ok" ? t("已复制") : t("复制地址")}
        </span>
      </button>
      {feedback === "error" && (
        <small role="alert">{t("复制失败，请手动选择地址")}</small>
      )}
    </div>
  );
}
export function ProjectCard({
  project: p,
  service,
  launch,
  action,
}: {
  project: Project;
  service?: Service;
  launch: () => void;
  action: (a: string) => Promise<string | undefined>;
}) {
  const [starting, setStarting] = useState(false);
  const [syncNote, setSyncNote] = useState("");
  const [syncing, setSyncing] = useState(false);
  return (
    <div className="pv-card">
      <div className="pv-row pv-card-top">
        <span>
          <Monitor size={16} />
        </span>
        <div className="pv-grow">
          <strong>{p.title}</strong>
          <small>
            {t(scenes[p.scene])} · {t("当前 v{0}", p.version)} ·{" "}
            {service ? t("运行中") : t("已停止")}
            {syncNote && " · " + syncNote}
          </small>
        </div>
        <button className="pv-btn pv-row" disabled={starting} onClick={launch}>
          <ExternalLink size={13} />
          {service ? t("浏览器预览") : t("启动并预览")}
        </button>
        <Icon
          title={t("从 Figma 更新")}
          disabled={syncing}
          on={() => {
            setSyncing(true);
            setSyncNote("");
            void action("sync")
              .then((text) => setSyncNote(text ?? ""))
              .finally(() => setSyncing(false));
          }}
        >
          {syncing ? <LoaderCircle size={14} /> : <RefreshCw size={14} />}
        </Icon>
        <Icon title={t("导出 HTML")} on={() => action("export")}>
          <Download size={14} />
        </Icon>
      </div>
      {service ? (
        <PreviewAddress key={service.url} url={service.url} />
      ) : (
        <div className="pv-no-address">
          <span>{t("服务已停止，启动后生成新地址")}</span>
          <button
            disabled={starting}
            onClick={async () => {
              setStarting(true);
              try {
                await action("start");
              } finally {
                setStarting(false);
              }
            }}
          >
            {starting ? t("正在启动") : t("仅获取地址")}
          </button>
        </div>
      )}
    </div>
  );
}

function describePreviewIssue(raw: string) {
  if (
    /No complete Studio design|Preview source|Missing managed|Missing screen|Select a Section|No visible|Node .+ not found|outside the bound page/i.test(
      raw,
    )
  )
    return t("未找到对应画板，请检查引用的选区和所在页面。");
  if (/too large|exceed|too_big|too many|nesting/i.test(raw))
    return t("选区内容超出限制，请减少画板或图层。");
  if (/Preview unavailable|Use create_preview first/i.test(raw))
    return t("当前对话还没有预览，请先创建。");
  if (
    /Interactive preview incomplete|(?:overlay|navigation|menu|tab) target|Missing (columns|navigation|filter)|Unknown preview node|binding|control/i.test(
      raw,
    )
  )
    return t("部分控件或弹窗缺少有效绑定，请查看详情。");
  if (/\bport\b|EADDRINUSE/i.test(raw))
    return t("预览端口不可用，请在设置中更换端口。");
  if (/changed|conflict|version/i.test(raw))
    return t("预览版本已更新，请刷新后重试。");
  if (/connect|timed out|closed|Figma plugin/i.test(raw))
    return t("请检查 Figma 插件连接后重试。");
  return serviceText(raw) || t("助手未保存交互预览，请重新生成。");
}
export function PreviewSteps({
  run,
  retry,
  sessionId,
  call,
}: {
  run: Run;
  retry?: () => void;
  sessionId: string;
  call: Call;
}) {
  const [history, setHistory] = useState<{
    version: number;
    report?: PreviewReport;
  }>();
  const [copied, setCopied] = useState(false);
  const steps = run.events.filter((e) =>
    [
      "preview.step",
      "preview.ready",
      "preview.saved",
      "preview.failed",
    ].includes(e.kind),
  );
  if (!steps.length) return null;
  const latest = steps.at(-1)!;
  const failure = latest.kind === "preview.failed";
  const saved = [...steps].reverse().find((e) => e.kind === "preview.saved");
  const valid = [...steps].reverse().find((e) => e.data.stage === "valid");
  const report: PreviewReport | undefined =
    valid?.data.report ??
    (history?.version === saved?.data.version ? history?.report : undefined);
  const running =
    run.status === "running" && !failure && latest.kind !== "preview.ready";
  const problem = failure || (!running && !saved);
  const events = new Map<
    string,
    { title: string; raw?: string; detail?: string }
  >();
  let cause = "";
  for (const e of steps) {
    const d = e.data;
    if (d.stage === "valid" || d.stage === "source") cause = "";
    if (
      e.kind === "preview.failed" &&
      cause &&
      !saved &&
      /助手未保存交互预览/.test(String(d.message))
    )
      continue;
    if (d.stage === "retry" || e.kind === "preview.failed") {
      cause = String(d.message ?? "");
      const key = /Preview unavailable|Use create_preview first/.test(cause)
        ? "empty"
        : cause;
      const raw = events.get(key)?.raw;
      events.set(key, {
        title: describePreviewIssue(cause),
        raw: raw ? (raw.includes(cause) ? raw : raw + "\n" + cause) : cause,
      });
      continue;
    }
    const title =
      d.stage === "source"
        ? t("已读取 {0} 个画板", d.screens)
        : d.stage === "capture"
          ? stepLabel(d)
          : d.stage === "valid"
            ? t("已校验 {0} 个画板和 {1} 个绑定", d.screens, d.controls)
            : e.kind === "preview.saved"
              ? d.unchanged
                ? t("画板没有变化")
                : t(
                    "预览 v{0} · {1} 个控件 · {2} 条模拟数据",
                    d.version,
                    d.controls,
                    d.rows,
                  )
              : d.openMode === "generate"
                ? saved?.data.unchanged
                  ? t("画板没有变化")
                  : t("已保存交互预览")
                : t("浏览器预览已就绪");
    const detail =
      d.stage === "source"
        ? (d.titles ?? report?.screens.map((s) => s.title))?.join(" · ")
        : e.kind === "preview.saved" && d.tool === "update_preview"
          ? [
              d.changed?.length
                ? t("更新画板 · {0}", d.changed.join(" · "))
                : "",
              d.removed?.length
                ? t("移除画板 · {0}", d.removed.join(" · "))
                : "",
            ]
              .filter(Boolean)
              .join(" / ")
          : undefined;
    if (
      d.stage === "capture" &&
      steps.some((s) => s.id > e.id && s.data.stage === "valid")
    )
      continue;
    const key =
      d.stage === "valid" ? "valid" : d.stage === "source" ? "source" : title;
    events.set(key, { title, detail });
  }
  const rows = [...events.values()];
  const heading = problem
    ? saved
      ? t("预览已保存，服务未启动")
      : t("预览未生成")
    : running
      ? t("正在生成预览")
      : t("交互预览已就绪");
  const hint = problem
    ? run.status === "interrupted" && !cause
      ? t("任务已停止。")
      : describePreviewIssue(cause)
    : running
      ? latest.kind === "preview.saved"
        ? t("已保存交互预览")
        : stepLabel(latest.data)
      : saved
        ? saved.data.unchanged
          ? t("画板没有变化") + " · v" + saved.data.version
          : t(
              "预览 v{0} · {1} 个控件 · {2} 条模拟数据",
              saved.data.version,
              saved.data.controls,
              saved.data.rows,
            )
        : "";
  const StateIcon = problem
    ? AlertCircle
    : running
      ? LoaderCircle
      : CheckCircle2;
  return (
    <section
      className="pv-progress"
      data-status={problem ? "issue" : running ? "running" : "done"}
    >
      <details
        onToggle={async (e) => {
          // Read legacy details only on demand, and only for the saved version.
          if (
            !e.currentTarget.open ||
            report ||
            !saved ||
            history?.version === saved.data.version
          )
            return;
          const version = saved.data.version;
          setHistory({ version });
          try {
            const { spec } = await call({ action: "read", sessionId, version });
            setHistory({ version, report: previewReport(spec) });
          } catch {
            /* A pruned version keeps its original event summary. */
          }
        }}
      >
        <summary>
          <StateIcon size={16} aria-hidden="true" />
          <span aria-live="polite">
            <b>{heading}</b>
            <small>
              {!problem && !running && report
                ? reportTitle(report) + " · " + t("{0} 条模拟数据", report.rows)
                : hint}
            </small>
          </span>
          <ChevronDown size={15} aria-hidden="true" />
        </summary>
        <ol>
          {rows.map(({ title, raw, detail }, i) => (
            <li key={i} className={raw ? "pv-log-warning" : ""}>
              {raw ? <AlertCircle size={13} /> : <FileCode2 size={13} />}
              <div>
                <strong>{title}</strong>
                {detail && <small>{detail}</small>}
                {raw && raw !== title && <code>{raw}</code>}
              </div>
            </li>
          ))}
        </ol>
        {report && (
          <div className="pv-breakdown">
            <h4>{t("页面与交互明细")}</h4>
            {report.screens.map((s, i) => (
              <div key={i} className="pv-screen">
                <div>
                  <span>{s.overlay ? t("弹窗") : t("页面")}</span>
                  <strong>{s.title}</strong>
                  <small>{t("{0} 个绑定", s.count)}</small>
                </div>
                {!!s.filters.length && (
                  <p>{t("筛选项 · {0}", s.filters.join(" / "))}</p>
                )}
                {!!s.actions.length && <p>{screenActions(s)}</p>}
              </div>
            ))}
            <small>
              {t("已校验控件与页面的关联，实际操作效果请在预览中确认。")}
            </small>
          </div>
        )}
      </details>
      {problem && (
        <div className="pv-recovery">
          {!saved && (
            <button
              type="button"
              disabled={!retry}
              onClick={retry}
              title={
                retry
                  ? t("将原需求和引用放回输入框，确认后发送")
                  : t("请先处理当前任务或草稿")
              }
            >
              <RotateCcw size={13} />
              {t("重新准备预览")}
            </button>
          )}
          <button
            type="button"
            onClick={() =>
              void copyText(rows.map((r) => r.raw ?? r.title).join("\n"))
                .then(setCopied)
                .catch(() => setCopied(false))
            }
          >
            {copied ? <Check size={13} /> : <Copy size={13} />}
            {copied ? t("已复制") : t("复制详情")}
          </button>
        </div>
      )}
    </section>
  );
}
