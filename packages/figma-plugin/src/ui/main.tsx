import { DesignSystemCard } from "./DesignSystemCard";
import { BuildInfo, Evidence, PreflightEvidence } from "./Evidence";
import { TaskProgress } from "./TaskProgress";
import {
  PreviewSteps,
  ServiceButton,
  Services,
  ProjectCard,
  PreviewSettingsPanel,
} from "./Preview";
import {
  previewSettings,
  type Project,
  type Service,
} from "../../../shared/src/preview";
import { t, useLocale, setLocale, serviceText } from "./i18n";
import { LOCALES, isLocale } from "../../../shared/src/locales";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { encode, decode } from "msgpackr";
import Markdown from "react-markdown";
import {
  ArrowUp,
  ArrowUpRight,
  Check,
  ChevronDown,
  Maximize2,
  Minimize2,
  PanelTopClose,
  PanelTopOpen,
  MoveDownRight,
  Palette,
  FileText,
  Layers,
  LoaderCircle,
  MessageSquare,
  Plus,
  Plug,
  Settings2,
  Sparkles,
  Square,
  Workflow,
  X,
  CircleAlert,
  Paperclip,
  PanelLeft,
  Brain,
  Terminal,
  MousePointer2,
} from "lucide-react";
import type {
  Run,
  Session,
  StudioState,
  Target,
} from "../../../shared/src/index";
import "./style.css";
import { useHostSettings } from "./useHostSettings";
import type { EnginePreferencesPatch } from "../../../shared/src/settings";
import { usePluginWindow } from "./usePluginWindow";
import {
  DEFAULT_WINDOW_SIZE,
  WIDE_WINDOW_SIZE,
  MINI_WINDOW_SIZE,
} from "../../../shared/src/window-size";
import { useFocusTrap } from "./useFocusTrap";
import { Select } from "./Select";
import { McpInstallation } from "./McpInstallation";
import { UpdateSettings } from "./UpdateSettings";
import { useUpdates } from "./useUpdates";
import { useUpdateNotice } from "./useUpdateNotice";
import { UpdateDialog } from "./UpdateDialog";
import { releaseUpdates } from "../../../shared/src/updates";
import { EngineSettingsPanel } from "./EngineSettings";
import {
  ENGINE_NAMES,
  cliEngineIdSchema,
  isCustomEngine,
  engineName,
  engineIdSchema,
  type EngineId,
} from "../../../shared/src/engines";
import { ModelControls } from "./ModelControls";
import type { ModelSelection } from "../../../shared/src/models";
import { Modal } from "./Modal";
import {
  THEMES,
  themeVariables,
  type ThemeId,
} from "../../../shared/src/themes";
import {
  PRODUCT_NAME,
  PRODUCT_SHORT_NAME,
  PRODUCT_LABEL,
  PRODUCT_TAGLINE,
  PRODUCT_VERSION,
  PRODUCT_RELEASE_LABEL,
} from "../../../shared/src/product";
import {
  outputStyleLabels,
  type StylePreference,
} from "../../../shared/src/generation";
import { ConversationHistory } from "./ConversationHistory";
import {
  DraftAttachments,
  MessageAttachments,
  useAttachments,
} from "./Attachments";
import { SkillsSettings } from "./SkillsSettings";
import { SelectionPicker } from "./SelectionPicker";
import { SelectionReferences } from "./SelectionReferences";
import { useComposerDraft } from "./useComposerDraft";
import type { SelectionReference } from "../../../shared/src/selection-context";
import { toolLabel } from "./activity-labels";
import { progressLabel, RunProgress } from "./RunProgress";
import {
  createChannelId,
  readPluginMessage,
} from "../../../shared/src/plugin-channel";
declare const __RUNTIME_URL__: string;
const endpoint = __RUNTIME_URL__;
const embedded = window.parent !== window;
const channelId = createChannelId();
const empty: StudioState = {
  sessions: [],
  groups: [],
  deletedSessions: [],
  codex: { status: "checking" },
  targets: [],
  version: PRODUCT_VERSION,
  skills: [],
};
function post(message: any) {
  if (embedded)
    window.parent.postMessage(
      { pluginMessage: { ...message, channelId } },
      "*",
    );
}
function Logo({ busy = false }: { busy?: boolean }) {
  return (
    <span className={`logo ${busy ? "logo-busy" : ""}`} aria-hidden="true">
      <i />
      <i />
      <i />
      <i />
    </span>
  );
}
function App() {
  const locale = useLocale();
  function changeLanguage(value: string) {
    if (isLocale(value)) hostSettings.update({ language: value });
  }
  useEffect(() => {
    document.documentElement.lang = locale;
    document.title = `${PRODUCT_NAME} · ${t(PRODUCT_LABEL)}`;
  }, [locale]);
  const [state, setState] = useState<StudioState>(empty),
    [connected, setConnected] = useState(false);
  const updateCheck = useUpdates(connected, state.updates, api);
  const hasUpdate = Boolean(
    state.updates &&
    releaseUpdates(state.updates.cache?.history[0], {
      plugin: PRODUCT_VERSION,
      ...state.updates.current,
    }).length,
  );
  const [target, setTarget] = useState<Target>(),
    [targetId, setTargetId] = useState(""),
    [selected, setSelected] = useState<string | null>(null);
  const hostSettings = useHostSettings(state.settings, connected, api, report);
  const {
    theme,
    designPreference,
    engines: enginePreferences,
  } = hostSettings.preferences;
  useEffect(
    () => setLocale(hostSettings.preferences.language),
    [hostSettings.preferences.language],
  );
  const [switchEngine, setSwitchEngine] = useState<EngineId>();
  const [switching, setSwitching] = useState(false);
  const [switchPresent, setSwitchPresent] = useState(false);
  function saveEnginePreferences(value: EnginePreferencesPatch) {
    hostSettings.update({ engines: value });
  }
  function changeModelSelection(value: ModelSelection) {
    saveEnginePreferences({ selections: { [engine]: value } });
  }
  function chooseEngine(value: string) {
    const next = engineIdSchema.parse(value);
    if (next === engine) return;
    if (session?.runs.length) setSwitchEngine(next);
    else if (session) setSwitchEngine(next);
    else saveEnginePreferences({ defaultEngine: next });
  }
  async function handoff() {
    if (!switchEngine || !session) return;
    setSwitching(true);
    try {
      const result = await api("/api/session/handoff", {
        sessionId: session.id,
        engine: switchEngine,
      });
      setState(result.state);
      setSelected(result.sessionId);
      saveEnginePreferences({
        defaultEngine: switchEngine,
      });
      setSwitchEngine(undefined);
    } catch (error) {
      report(error);
    } finally {
      setSwitching(false);
    }
  }
  const [input, setInput] = useState(""),
    [settings, setSettings] = useState(false);
  const [references, setReferences] = useState<SelectionReference[]>([]);
  const [capturing, setCapturing] = useState(false);
  const [settingsPresent, setSettingsPresent] = useState(false);
  const [hub, showHub] = useState(false);
  const previewData = connected
    ? (state.previews ?? { projects: [], services: [] })
    : { projects: state.previews?.projects ?? [], services: [] };
  const prefs = hostSettings.preferences.preview ?? previewSettings.parse({});
  const callPreview = (args: Record<string, unknown>) =>
    api("/api/preview", args);
  const projects = previewData.projects.filter((p) => p.sessionId === selected);
  const settingsActive = settings || settingsPresent || hub;
  const settingsTabs = [
    { id: "general", label: t("通用") },
    { id: "engines", label: t("AI 助手") },
    { id: "mcp", label: t("MCP 配置") },
    { id: "skills", label: t("Skills") },
    { id: "preview", label: t("预览") },
  ] as const;
  const [settingsTab, setSettingsTab] =
    useState<(typeof settingsTabs)[number]["id"]>("general");
  const [reconnect, setReconnect] = useState(0);
  const [contextError, setContextError] = useState("");
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState(""),
    [sending, setSending] = useState(false),
    [sidebar, setSidebar] = useState(false);
  const attachments = useAttachments(report);
  const [dragging, setDragging] = useState(false);
  const [historyModal, setHistoryModal] = useState(false);
  const pluginWindow = usePluginWindow(
    embedded,
    post,
    hostSettings.preferences.window,
    hostSettings.ready,
    (window) => hostSettings.update({ window }),
  );
  const mini = pluginWindow.mini;
  const compact = pluginWindow.size.width < 900;
  const nextWindowSize = compact ? WIDE_WINDOW_SIZE : DEFAULT_WINDOW_SIZE;
  const [updatePresent, setUpdatePresent] = useState(false);
  const updateNotice = useUpdateNotice(
    state.updates,
    connected &&
      updateCheck.checked &&
      !updateCheck.busy &&
      !state.activeRunId &&
      !sending &&
      !settingsActive &&
      !switchPresent &&
      !switchEngine &&
      !historyModal &&
      !mini &&
      !(sidebar && compact) &&
      !updatePresent,
    api,
    !input.trim(),
  );
  const updateActive = updateNotice.open || updatePresent;
  useEffect(() => setSidebar(false), [compact]);
  const sidebarRef = useRef<HTMLElement>(null);
  useFocusTrap(
    sidebar &&
      compact &&
      !settingsActive &&
      !historyModal &&
      !switchPresent &&
      !updateActive,
    sidebarRef,
    () => setSidebar(false),
  );
  const socket = useRef<WebSocket | undefined>(undefined),
    targetRef = useRef(target),
    bottom = useRef<HTMLDivElement>(null),
    textArea = useRef<HTMLTextAreaElement>(null);
  targetRef.current = target;
  const session = state.sessions.find((s) => s.id === selected);
  const engine = session
    ? (session.engine ?? "codex")
    : enginePreferences.defaultEngine;
  const profile = state.apiAssistants?.find((p) => p.id === engine);
  const assistantDeleted = Boolean(
    state.apiAssistants && isCustomEngine(engine) && !profile,
  );
  const displayEngineName = engineName(
    engine,
    state.apiAssistants,
    session?.engineName,
  );
  const engineOptions = [
    ...cliEngineIdSchema.options.map((id) => ({
      value: id,
      label: ENGINE_NAMES[id],
      description: t("使用本地 {0} CLI", ENGINE_NAMES[id]),
    })),
    ...(state.apiAssistants ?? []).map((p) => ({
      value: p.id,
      label: p.name,
      description: `API · ${p.model}`,
    })),
  ];
  if (assistantDeleted)
    engineOptions.push({
      value: engine,
      label: t("{0}（已删除）", displayEngineName),
      description: t("助手配置已删除"),
    });
  useEffect(() => {
    if (
      state.apiAssistants &&
      switchEngine &&
      isCustomEngine(switchEngine) &&
      !state.apiAssistants.some((p) => p.id === switchEngine)
    )
      setSwitchEngine(undefined);
  }, [state.apiAssistants, switchEngine]);
  const modelSelection = enginePreferences.selections[engine] ?? {};
  const engineStatus =
    state.engines?.find((e) => e.id === engine) ??
    (engine === "codex" ? { ...state.codex, auth: "unknown" } : undefined);
  useEffect(() => {
    if (selected && !state.sessions.some((s) => s.id === selected)) {
      setSelected(null);
      setInput("");
      attachments.clear();
      setReferences([]);
    }
  }, [selected, state.sessions]);
  const selectedTarget =
    target ??
    state.targets.find((t) => t.instanceId === targetId) ??
    state.targets[0];
  const canGenerate =
    connected &&
    Boolean(
      selectedTarget &&
      state.targets.some(
        (t) =>
          t.instanceId === selectedTarget.instanceId &&
          t.pageId === selectedTarget.pageId,
      ),
    );
  const cliInstalled = connected && engineStatus?.status === "available";
  const cliReady =
    cliInstalled && engineStatus?.auth !== "required" && !engineStatus?.message;
  const connectionLabel =
    isCustomEngine(engine) && connected
      ? !profile
        ? t("助手配置已删除")
        : profile.test?.chat
          ? t("助手就绪")
          : profile.test
            ? t("测试失败")
            : t("未测试")
      : !connected
        ? t("服务未连接")
        : engineStatus?.status === "missing"
          ? t("未安装 CLI")
          : engineStatus?.auth === "required"
            ? t("需要登录")
            : engineStatus?.message
              ? t("模型检查失败")
              : engineStatus?.status === "error"
                ? t("CLI 异常")
                : !cliReady
                  ? t("检查 CLI 中")
                  : t("助手就绪");
  const connectionHint = !connected
    ? t("未连接到本地服务，启动后会自动重连。")
    : assistantDeleted
      ? t("此对话的助手已删除，请切换其他助手或新建对话。")
      : !cliReady
        ? engineStatus?.message || t("请在设置的 AI 助手中检查安装与登录状态。")
        : embedded && !target
          ? contextError || t("正在读取 Figma 画布信息…")
          : !canGenerate
            ? t("在 Figma 中打开插件后，画布会自动连接。")
            : "";
  const running = Boolean(state.activeRunId);
  const activeSession = state.sessions.find((s) =>
    s.runs.some((r) => r.id === state.activeRunId),
  );
  const activeRun = activeSession?.runs.find((r) => r.id === state.activeRunId);
  const composerValue = {
    sessionId: selected,
    prompt: input,
    references,
    attachments: attachments.items
      .filter((item) => item.data !== undefined)
      .map(({ name, mime, data }) => ({ name, mime, data: data! })),
  };
  const composerLatest = useRef(composerValue);
  composerLatest.current = composerValue;
  const composerTarget = useRef(selectedTarget);
  composerTarget.current = selectedTarget;
  const composerDraft = useComposerDraft(
    selectedTarget,
    connected,
    composerValue,
    (draft) => {
      setSelected(draft.sessionId);
      setInput(draft.prompt);
      setReferences(draft.references);
      attachments.restore(draft.attachments);
    },
    api,
    report,
  );
  async function captureReference(nodeIds: string[]) {
    if (
      !selectedTarget ||
      !canGenerate ||
      !composerDraft.ready ||
      capturing ||
      sending ||
      !nodeIds.length
    )
      return false;
    setCapturing(true);
    const originalSession = selected;
    try {
      await composerDraft.flush();
      const reference: SelectionReference = await api(
        "/api/selection/capture",
        {
          instanceId: selectedTarget.instanceId,
          pageId: selectedTarget.pageId,
          id: createChannelId(),
          nodeIds,
        },
      );
      const current = composerLatest.current;
      if (
        current.sessionId !== originalSession ||
        composerTarget.current?.fileKey !== selectedTarget.fileKey ||
        composerTarget.current?.pageId !== selectedTarget.pageId
      )
        throw Error(t("对话已切换，请在当前对话重新添加选区。"));
      const signature = (r: SelectionReference) =>
        `${r.fileKey}/${r.pageId}/${r.nodes
          .map((n) => n.id)
          .sort()
          .join(",")}`;
      const next = [
        ...current.references.filter(
          (r) => r.id !== reference.id && signature(r) !== signature(reference),
        ),
        reference,
      ];
      if (next.length > 4)
        throw Error(t("每条消息最多引用 4 组选区，请先移除一组。"));
      setReferences(next);
      await composerDraft.flush({ ...current, references: next });
      setSidebar(false);
      textArea.current?.focus();
      return true;
    } catch (error) {
      report(error);
      return false;
    } finally {
      setCapturing(false);
    }
  }
  async function focusReference(reference: SelectionReference) {
    try {
      const matches = state.targets.filter(
        (target) =>
          target.fileKey === reference.fileKey &&
          target.pageId === reference.pageId,
      );
      if (matches.length !== 1)
        throw Error(t("请在引用对应的 Figma 页面打开插件后重试。"));
      await api("/api/focus", {
        instanceId: matches[0].instanceId,
        fileKey: reference.fileKey,
        pageId: reference.pageId,
        nodeIds: reference.nodes.map((node) => node.id),
      });
    } catch (error) {
      report(error);
    }
  }
  async function api(path: string, body?: any) {
    const response = await fetch(endpoint + path, {
      method: body === undefined ? "GET" : "POST",
      headers: {
        "content-type": "application/json",
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = await response.json();
    if (!response.ok || !data.ok) throw new Error(data.error || t("请求失败"));
    return data.data;
  }
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.style.colorScheme =
      theme === "dark" ? "dark" : "light";
    const palette = THEMES.find((item) => item.id === theme)!;
    for (const [key, value] of Object.entries(themeVariables(palette)))
      document.documentElement.style.setProperty(key, value);
  }, [theme]);
  function changeTheme(value: ThemeId) {
    hostSettings.update({ theme: value });
  }
  function report(error: unknown) {
    setError(error instanceof Error ? error.message : String(error));
  }
  useEffect(() => {
    function message(event: MessageEvent) {
      if (!embedded) return;
      const m = readPluginMessage(event.data, channelId);
      if (!m) return;
      if (m.type === "studio.context") {
        setContextError("");
        setTarget(m.target);
        setTargetId(m.target.instanceId);
      }
      if (m.type === "studio.context-error") setContextError(m.message);
      if (
        m.type === "bridge.response" &&
        socket.current?.readyState === WebSocket.OPEN
      )
        socket.current.send(encode(m));
    }
    window.addEventListener("message", message);
    post({ type: "studio.ready" });
    const timer = setInterval(() => {
      if (!targetRef.current) post({ type: "studio.ready" });
    }, 1500);
    return () => {
      clearInterval(timer);
      window.removeEventListener("message", message);
    };
  }, []);
  useEffect(() => {
    setConnected(false);
    let stopped = false,
      retry: ReturnType<typeof setTimeout>;
    let currentSocket: WebSocket | undefined;
    function connect() {
      if (stopped) return;
      const ws = new WebSocket(endpoint.replace("http", "ws") + "/ws");
      socket.current = ws;
      currentSocket = ws;
      const handshake = setTimeout(() => ws.close(), 8000);
      ws.binaryType = "arraybuffer";
      ws.onopen = () =>
        ws.send(
          encode({
            type: "hello",
            protocol: 1,
            target: targetRef.current,
          }),
        );
      ws.onmessage = (event) => {
        if (stopped || socket.current !== ws) return;
        let m: any;
        try {
          m = decode(new Uint8Array(event.data));
        } catch {
          return;
        }
        if (m.type === "ready") {
          clearTimeout(handshake);
          setConnected(true);
          if (targetRef.current)
            ws.send(encode({ type: "target", target: targetRef.current }));
          setError("");
        }
        if (m.type === "state") setState(m.state);
        if (m.type === "updates.state")
          setState((previous) => ({ ...previous, updates: m.updates }));
        if (m.type === "preview.state")
          setState((previous) => ({ ...previous, previews: m.previews }));
        if (m.type === "settings.state")
          setState((previous) => ({ ...previous, settings: m.settings }));
        if (m.type === "skills.state")
          setState((previous) => ({ ...previous, skillLibrary: m.skills }));
        if (m.type === "engines.status")
          setState((previous) => ({ ...previous, engines: m.engines }));
        if (m.type === "codex.status")
          setState((previous) => ({ ...previous, codex: m.codex }));
        if (m.type === "event")
          setState((previous) => ({
            ...previous,
            sessions: previous.sessions.map((s) =>
              s.id !== m.sessionId
                ? s
                : {
                    ...s,
                    runs: s.runs.map((r) =>
                      r.id !== m.event.runId
                        ? r
                        : {
                            ...r,
                            ...(m.event.kind === "task.planned"
                              ? {
                                  project: m.event.data.project,
                                  outputStyle: m.event.data.project?.style,
                                  preview: m.event.data.preview,
                                }
                              : {}),
                            events: r.events.some((e) => e.id === m.event.id)
                              ? r.events
                              : [...r.events, m.event],
                          },
                    ),
                  },
            ),
          }));
        if (m.type === "bridge.request" || m.type === "bridge.cancel") post(m);
        if (m.type === "error") setError(m.message);
      };
      ws.onerror = () => {
        if (!stopped && socket.current === ws) setConnected(false);
      };
      ws.onclose = (event) => {
        clearTimeout(handshake);
        if (stopped || socket.current !== ws) return;
        setConnected(false);
        if (!stopped && event.code !== 4001) retry = setTimeout(connect, 1800);
        if (event.code === 4001)
          setError(t("插件与本地服务版本不一致，请重新构建并重开插件。"));
      };
    }
    connect();
    return () => {
      stopped = true;
      clearTimeout(retry);
      currentSocket?.close();
    };
  }, [reconnect]);
  useEffect(() => {
    if (target && socket.current?.readyState === WebSocket.OPEN)
      socket.current.send(encode({ type: "target", target }));
  }, [target]);
  useEffect(() => {
    if (bottom.current)
      bottom.current.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [selected, session?.runs.length, session?.runs.at(-1)?.events.length]);
  useEffect(() => {
    if (!connected) return;
    const timer = setInterval(() => {
      void fetch(endpoint + "/health").catch(() => {});
    }, 15000);
    return () => clearInterval(timer);
  }, [connected]);
  async function recheck() {
    setChecking(true);
    setError("");
    try {
      const result = await api("/api/diagnostics", {});
      setState((previous) => ({ ...previous, ...result }));
    } catch {
      setError(t("未连接到本地服务，请先在项目目录运行 pnpm start。"));
    } finally {
      if (!connected) setReconnect((value) => value + 1);
      post({ type: "studio.ready" });
      setChecking(false);
    }
  }
  async function submit() {
    if (
      (!input.trim() && !attachments.items.length) ||
      attachments.reading ||
      sending ||
      capturing ||
      composerDraft.conflict ||
      (selectedTarget && !composerDraft.ready) ||
      running ||
      session?.deletionPending
    )
      return;
    if (!cliReady) {
      setSettingsTab(connected ? "engines" : "mcp");
      setSettings(true);
      return;
    }
    setSending(true);
    setError("");
    try {
      if (selectedTarget) await composerDraft.flush();
      const result = await api("/api/run", {
        prompt: input,
        attachments: attachments.uploads(),
        references,
        modelSelection,
        engine,
        sessionId: selected ?? undefined,
        instanceId: selectedTarget?.instanceId,
      });
      setInput("");
      attachments.clear();
      setReferences([]);
      setSidebar(false);
      const latest = await api("/api/state");
      setState(latest);
      setSelected(result.sessionId);
    } catch (e) {
      report(e);
    } finally {
      setSending(false);
    }
  }
  function openExternal(url: string) {
    if (embedded) post({ type: "studio.open-preview", url });
    else window.open(url, "_blank", "noopener,noreferrer");
  }
  function switchSession(id: string) {
    if (selected !== id) {
      setSelected(id);
      setInput("");
      setReferences([]);
      attachments.clear();
    }
    setSidebar(false);
    showHub(false);
  }
  async function launch(id: string, projectId: string) {
    // Resolve by project on every launch. A cached service may have expired or moved.
    const win = !embedded ? window.open("about:blank", "_blank") : null;
    if (win) win.opener = null;
    try {
      const item: Service = await callPreview({
        action: "start",
        sessionId: id,
        projectId,
      });
      if (win) win.location.replace(item.url);
      else openExternal(item.url);
    } catch (e) {
      win?.close();
      report(e);
    }
  }
  function projectCard(project: Project) {
    return (
      <ProjectCard
        key={project.projectId}
        project={project}
        service={previewData.services.find(
          (i) => i.projectId === project.projectId,
        )}
        launch={() => void launch(project.sessionId, project.projectId)}
        action={(action) => projectAction(project, action)}
      />
    );
  }
  async function projectAction(project: Project, action: string) {
    if (!session) return;
    try {
      const data = await callPreview({
        action,
        sessionId: session.id,
        projectId: project.projectId,
        base: project.version,
      });
      if (action === "start") return data.url;
      if (action === "sync")
        return data.unchanged
          ? t("画板没有变化")
          : t("已更新预览 v{0}", data.version);
      if (action === "export") {
        const link = document.createElement("a");
        link.href = URL.createObjectURL(
          new Blob([data], { type: "text/html" }),
        );
        link.download = "preview.html";
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 2000);
      }
    } catch (e) {
      report(e);
    }
  }
  async function focus(nodeIds: string[]) {
    if (!session?.target) return;
    setError("");
    try {
      await api("/api/focus", {
        sessionId: session.id,
        nodeIds,
      });
    } catch (e) {
      report(e);
    }
  }
  const suggestions = [
    {
      icon: <Layers size={19} />,
      label: t("设计 APP 界面"),
      title: t("从一个好用的页面开始"),
      prompt: t(
        "请设计一个移动端阅读 APP 的首页、书籍详情和加入书架反馈，使用真实示例文案，体现清晰的信息层级和统一的组件风格。按当前选择的生成效果制作，先完善一个代表页面，再扩展其他页面和必要状态。按任务阶段自行选择相关 Skills，不预设品牌规范。页面和静态流程标注放在一个独立 Section，保留已有设计；完成后检查实际画面并说明验证结果。",
      ),
    },
    {
      icon: <Workflow size={19} />,
      label: t("梳理用户流程"),
      title: t("让每一步流转都清晰"),
      prompt: t(
        "帮我设计一个手机验证码登录流程，包含新用户注册、验证码错误和成功状态，并用箭头说明每个按钮的去向。",
      ),
    },
    {
      icon: <MousePointer2 size={19} />,
      label: t("继续打磨设计"),
      title: t("从当前选区开始优化"),
      prompt: t(
        "先读取当前 Figma 选区，分析布局和信息层级，再给我一个具体的优化方案。暂时不修改画布。",
      ),
    },
  ];
  return (
    <div
      className={`app ${sidebar ? "sidebar-open" : ""} ${pluginWindow.resizing ? "resizing" : ""}`}
      data-layout={compact ? "compact" : "wide"}
      data-window-mode={mini ? "mini" : "full"}
      style={
        {
          "--mini-width": `${MINI_WINDOW_SIZE.width}px`,
          "--mini-height": `${MINI_WINDOW_SIZE.height}px`,
        } as React.CSSProperties
      }
    >
      {sidebar && compact && (
        <button
          className="drawer-scrim"
          tabIndex={-1}
          aria-label={t("关闭对话列表遮罩")}
          onClick={() => setSidebar(false)}
        />
      )}
      <aside
        ref={sidebarRef}
        className="sidebar"
        role={compact ? "dialog" : undefined}
        aria-modal={compact && sidebar ? true : undefined}
        aria-label={t("对话列表")}
        inert={
          settingsActive ||
          switchPresent ||
          historyModal ||
          updateActive ||
          (compact && !sidebar)
        }
      >
        <div className="brand">
          <Logo />
          <span>
            {PRODUCT_SHORT_NAME}
            <small>{t(PRODUCT_TAGLINE)}</small>
          </span>
          <button
            className="icon-button drawer-close"
            aria-label={t("关闭对话列表")}
            onClick={() => setSidebar(false)}
          >
            <X size={18} />
          </button>
        </div>
        <button
          className="new-chat"
          onClick={() => {
            setSelected(null);
            setInput("");
            attachments.clear();
            setReferences([]);
            setSidebar(false);
          }}
        >
          <Plus size={17} />
          {t("新建对话")}
        </button>
        <div className="sidebar-label">{t("工作空间")}</div>
        <button className="nav-item active" onClick={() => setSidebar(false)}>
          <MessageSquare size={17} />
          <span className="workspace-copy">
            <span>{t("原型 / UI 设计")}</span>
            <small>
              v{PRODUCT_VERSION} · {t(PRODUCT_RELEASE_LABEL)}
            </small>
          </span>
        </button>
        <ConversationHistory
          state={state}
          selected={selected}
          connected={connected}
          onSelect={(id) => {
            setSelected(id);
            setInput("");
            attachments.clear();
            setReferences([]);
            setSidebar(false);
          }}
          onCommand={async (command) => {
            setState(await api("/api/history", command));
          }}
          onModalChange={setHistoryModal}
        />
        <div className="sidebar-bottom">
          <div className="version">{PRODUCT_NAME}</div>
        </div>
      </aside>
      <main
        inert={
          settingsActive ||
          switchPresent ||
          historyModal ||
          updateActive ||
          (sidebar && compact)
        }
      >
        <header>
          <div className="header-title">
            <button
              className="icon-button mobile-menu"
              aria-label={t("展开对话列表")}
              aria-expanded={sidebar}
              onClick={() => setSidebar(!sidebar)}
            >
              <PanelLeft size={19} />
            </button>
            <span>{PRODUCT_SHORT_NAME}</span>
            <span className="header-subtitle">{t(PRODUCT_LABEL)}</span>
          </div>
          <div className="header-right">
            <button
              className="local-tag"
              onClick={() => {
                if (mini) {
                  pluginWindow.changeMini(false);
                  if (running) return;
                }
                setSettingsTab("mcp");
                setSettings(true);
              }}
              aria-label={
                mini && running ? t("恢复完整模式") : t("查看连接状态")
              }
            >
              <span className="status-part" aria-live="polite">
                <span className={`dot ${cliReady ? "online" : ""}`} />
                <span
                  className="status-label"
                  title={
                    mini && error
                      ? error
                      : mini && connected && activeRun
                        ? progressLabel(activeRun)
                        : connectionHint || connectionLabel
                  }
                >
                  {mini && error
                    ? error
                    : mini && connected && activeRun
                      ? progressLabel(activeRun)
                      : connectionLabel}
                </span>
              </span>
              <span className="status-separator" />
              <span className="status-part">
                <span className={`dot ${canGenerate ? "online" : ""}`} />
                Bridge {canGenerate ? t("已连接") : t("未连接")}
              </span>
            </button>
            {embedded && !mini && (
              <button
                className="icon-button"
                aria-label={compact ? t("切换宽屏布局") : t("切换紧凑布局")}
                title={
                  compact
                    ? t(
                        "宽屏 {0} × {1}",
                        nextWindowSize.width,
                        nextWindowSize.height,
                      )
                    : t(
                        "紧凑 {0} × {1}",
                        nextWindowSize.width,
                        nextWindowSize.height,
                      )
                }
                onClick={() =>
                  pluginWindow.resize(
                    nextWindowSize.width,
                    nextWindowSize.height,
                  )
                }
              >
                {compact ? <Maximize2 size={17} /> : <Minimize2 size={17} />}
              </button>
            )}
            {!mini && (
              <ServiceButton
                open={() => showHub(true)}
                services={previewData.services}
                disabled={!connected}
              />
            )}
            {!mini && (
              <button
                className="icon-button settings-toggle"
                aria-label={t("连接与设置")}
                onClick={() => setSettings(true)}
              >
                <Settings2 size={17} />
                {hasUpdate && (
                  <span
                    className="update-dot"
                    role="img"
                    aria-label={t("有可用更新")}
                  />
                )}
              </button>
            )}
            <button
              className="icon-button window-mode-toggle"
              aria-label={mini ? t("恢复完整模式") : t("切换到 mini 模式")}
              title={mini ? t("恢复完整模式") : t("切换到 mini 模式")}
              aria-pressed={mini}
              onClick={() => {
                setSidebar(false);
                pluginWindow.changeMini(!mini);
              }}
            >
              {mini ? <PanelTopOpen size={17} /> : <PanelTopClose size={17} />}
            </button>
          </div>
        </header>
        <div className="context-bar">
          <Layers size={16} aria-hidden="true" />
          {selectedTarget ? (
            <>
              <span className="context-name">{selectedTarget.fileName}</span>
              <span className="context-divider">/</span>
              <span className="context-page">{selectedTarget.pageName}</span>
              <span className="selection-count">
                {selectedTarget.selection.length}
                {t(" 个选中")}
              </span>
            </>
          ) : (
            <>
              <span>{embedded ? t("Figma 画布") : t("浏览器预览")}</span>
              <span className="context-divider">/</span>
              <span className="context-page">
                {t("连接 Figma 后可生成图层")}
              </span>
            </>
          )}
        </div>
        <div className="conversation" aria-label={t("设计对话内容")}>
          {!session ? (
            <div className="welcome">
              <div className="welcome-mark">
                <Logo />
                <span>{t("你的 AI 设计搭档")}</span>
              </div>
              <h1>
                {t("把想法变成")}
                <br />
                {t("可编辑的设计")}
                <span>
                  {locale === "ja" || locale.startsWith("zh") ? "。" : "."}
                </span>
              </h1>
              <p className="welcome-copy">
                {t("从一句话开始，一起完成页面、弹窗和交互流程。")}
              </p>
              <div className="suggestions">
                {suggestions.map((s) => (
                  <button
                    className="suggestion"
                    key={s.label}
                    onClick={() => {
                      setInput(s.prompt);
                      textArea.current?.focus();
                    }}
                  >
                    <div className="suggestion-top">
                      {s.icon}
                      <ArrowUpRight size={15} />
                    </div>
                    <strong>{s.label}</strong>
                    <span>{s.title}</span>
                  </button>
                ))}
              </div>
              <div className="welcome-note">
                <Workflow size={14} />
                {t("页面、弹窗与流程标注，在同一个设计空间里。")}
              </div>
            </div>
          ) : (
            <div className="messages">
              {session.parentSessionId && (
                <p className="handoff-notice">
                  {t(
                    "关联对话：已携带最近摘要、附件和当前设计，原对话保持独立。",
                  )}
                </p>
              )}
              {session.runs.map((run) => (
                <RunView
                  key={run.id}
                  run={run}
                  callPreview={callPreview}
                  retryPreview={
                    !running &&
                    !sending &&
                    !input.trim() &&
                    !references.length &&
                    !attachments.items.length
                      ? () => {
                          setInput(run.prompt || t("生成 HTML 预览"));
                          setReferences(run.selectionReferences ?? []);
                          textArea.current?.focus();
                        }
                      : undefined
                  }
                  previewCard={projects
                    .filter((p) => p.runId === run.id)
                    .map(projectCard)}
                  sessionId={session.id}
                  focus={focus}
                  focusReference={focusReference}
                  approve={async (data) => {
                    try {
                      await api("/api/approval", data);
                    } catch (e) {
                      report(e);
                    }
                  }}
                />
              ))}
              {projects
                .filter(
                  (p) =>
                    !p.runId || !session.runs.some((r) => r.id === p.runId),
                )
                .map(projectCard)}
            </div>
          )}
          <div ref={bottom} />
        </div>
        <div className="composer-area">
          {error && (
            <div className="error-banner" role="alert">
              <span>{serviceText(error)}</span>
              <button
                className="icon-button"
                aria-label={t("关闭提示")}
                onClick={() => setError("")}
              >
                <X size={14} />
              </button>
            </div>
          )}
          {activeRun && (
            <>
              <RunProgress run={activeRun} />
              {activeSession?.id !== selected && (
                <button
                  className="active-task-link"
                  onClick={() => setSelected(activeSession!.id)}
                >
                  {t("查看正在运行的对话")}
                </button>
              )}
            </>
          )}
          {session?.deletionPending && (
            <p className="run-error">
              {t("此对话等待完成删除，请在批量管理中重试删除。")}
            </p>
          )}
          <div
            className={`composer ${dragging ? "dragging" : ""}`}
            onDragOver={(e) => {
              if (e.dataTransfer.types.includes("Files")) {
                e.preventDefault();
                setDragging(true);
              }
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node))
                setDragging(false);
            }}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              if (!running && !sending)
                void attachments.add(Array.from(e.dataTransfer.files));
            }}
            onPaste={(e) => {
              if (e.clipboardData.files.length && !running && !sending) {
                e.preventDefault();
                void attachments.add(Array.from(e.clipboardData.files));
              }
            }}
          >
            {composerDraft.conflict && (
              <div className="draft-conflict" role="alert">
                <span>{t("另一窗口也有未发送的内容。选择要保留的草稿。")}</span>
                <button
                  type="button"
                  onClick={() => {
                    setError("");
                    void composerDraft.resolveConflict(true);
                  }}
                >
                  {t("保留当前草稿")}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setError("");
                    void composerDraft.resolveConflict(false);
                  }}
                >
                  {t("使用另一份草稿")}
                </button>
              </div>
            )}
            {dragging && (
              <div className="attachment-drop-hint">
                {t("松开以添加图片或文件")}
              </div>
            )}
            {attachments.items.length > 0 && (
              <DraftAttachments
                items={attachments.items}
                remove={attachments.remove}
                disabled={sending || running}
              />
            )}
            <SelectionReferences
              items={references}
              remove={(id) =>
                setReferences((items) => items.filter((item) => item.id !== id))
              }
              focus={focusReference}
              disabled={sending}
            />
            <textarea
              disabled={
                sending ||
                Boolean(selectedTarget && !composerDraft.ready) ||
                Boolean(session?.deletionPending)
              }
              ref={textArea}
              aria-label={t("描述你的设计想法")}
              placeholder={
                session
                  ? t("继续描述你想调整的地方…")
                  : t("描述你的想法，或告诉我想做一个怎样的页面…")
              }
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (
                  e.key === "Enter" &&
                  !e.shiftKey &&
                  !e.nativeEvent.isComposing
                ) {
                  e.preventDefault();
                  void submit();
                }
              }}
            />
            <div className="composer-toolbar">
              <div className="composer-options">
                <SelectionPicker
                  key={`${selectedTarget?.instanceId}/${selectedTarget?.pageId}/${selected}`}
                  nodes={selectedTarget?.selection ?? []}
                  connected={canGenerate}
                  ready={composerDraft.ready && !sending}
                  busy={capturing}
                  add={captureReference}
                />

                <label
                  className="icon-button attachment-button"
                  title={t("添加图片或文件 \u00B7 支持拖拽与粘贴图片")}
                >
                  <Paperclip size={17} />
                  <input
                    className="attachment-file-input"
                    type="file"
                    multiple
                    aria-label={t("添加图片或文件")}
                    disabled={
                      running || sending || attachments.items.length >= 8
                    }
                    onChange={async (e) => {
                      const control = e.currentTarget;
                      const files = Array.from(control.files ?? []);
                      try {
                        await attachments.add(files);
                      } catch (error) {
                        report(error);
                      } finally {
                        control.value = "";
                      }
                    }}
                  />
                </label>
              </div>
              <div className="composer-actions">
                <div className="engine-choice">
                  <Select
                    compact
                    label={t("AI 助手")}
                    value={engine}
                    disabled={running || sending || switching}
                    onChange={chooseEngine}
                    options={engineOptions}
                  />
                </div>
                {!assistantDeleted && (
                  <ModelControls
                    engine={engine}
                    name={displayEngineName}
                    revision={profile?.revision}
                    ready={cliInstalled}
                    busy={running || sending}
                    selection={modelSelection}
                    activeModel={
                      activeSession?.id === session?.id
                        ? activeRun?.cliModel
                        : undefined
                    }
                    onChange={changeModelSelection}
                    api={api}
                  />
                )}
                {running ? (
                  <button
                    className="send-button stop"
                    aria-label={t("停止任务")}
                    onClick={() => void api("/api/stop", {}).catch(report)}
                  >
                    <Square
                      size={11}
                      fill="currentColor"
                      strokeWidth={0}
                      aria-hidden="true"
                    />
                  </button>
                ) : (
                  <button
                    className="send-button"
                    aria-label={t("发送消息")}
                    disabled={
                      (!input.trim() && !attachments.items.length) ||
                      attachments.reading ||
                      sending ||
                      capturing ||
                      composerDraft.conflict ||
                      Boolean(selectedTarget && !composerDraft.ready) ||
                      !cliReady ||
                      Boolean(session?.deletionPending)
                    }
                    onClick={() => void submit()}
                  >
                    {sending ? (
                      <LoaderCircle size={18} className="spin" />
                    ) : (
                      <ArrowUp size={20} />
                    )}
                  </button>
                )}
              </div>
            </div>
          </div>
          {assistantDeleted && (
            <div className="composer-caption" role="status">
              {t("此对话的助手已删除，请切换其他助手或新建对话。")}
            </div>
          )}
        </div>
      </main>
      <aside
        className="inspector"
        inert={settingsActive || switchPresent || historyModal || updateActive}
      >
        <div className="inspector-title">{t("设计上下文")}</div>
        <div className="context-card">
          <div className="card-icon">
            <Layers size={20} />
          </div>
          <strong>{t("当前设计文件")}</strong>
          <p>
            {selectedTarget
              ? `${selectedTarget.fileName} · ${selectedTarget.pageName}`
              : t("在 Figma 中打开 Figma Agent Studio，将想法落到真实图层。")}
          </p>
          <span className="mini-label">FIGMA WORKSPACE</span>
        </div>
        <div className="inspector-title next">{t("工作方式")}</div>
        <div className="how-item">
          <span>01</span>
          <div>
            <strong>{t("聊清楚想法")}</strong>
            <p>{t("目标、页面和关键操作")}</p>
          </div>
        </div>
        <div className="how-item">
          <span>02</span>
          <div>
            <strong>{t("看见生成过程")}</strong>
            <p>{t("计划、思考摘要与执行记录")}</p>
          </div>
        </div>
        <div className="how-item">
          <span>03</span>
          <div>
            <strong>{t("在画布里继续打磨")}</strong>
            <p>{t("真实图层，可编辑，可调整")}</p>
          </div>
        </div>
        <div className="inspector-foot">
          <Logo />
          <p>
            Good ideas deserve
            <br />a place to take shape.
          </p>
        </div>
      </aside>
      {embedded && !mini && (
        <button
          className="resize-handle"
          disabled={
            settings || historyModal || updateActive || (sidebar && compact)
          }
          aria-label={t("调整插件宽高，拖拽或使用方向键")}
          title={t("拖动调整宽高 \u00B7 方向键微调")}
          {...pluginWindow.handle}
        >
          <MoveDownRight size={17} />
        </button>
      )}
      {pluginWindow.resizing && (
        <output className="size-feedback">
          {pluginWindow.size.width} × {pluginWindow.size.height}
        </output>
      )}
      <Services
        data={previewData}
        open={hub}
        close={() => showHub(false)}
        launch={launch}
        select={switchSession}
        settings={() => {
          showHub(false);
          setSettingsTab("preview");
          setSettings(true);
        }}
        timeout={prefs.idleTimeoutMinutes}
        call={callPreview}
        refresh={() => void api("/api/state").then(setState).catch(report)}
      />
      <UpdateDialog
        key={updateNotice.release?.version}
        release={updateNotice.release}
        current={{
          plugin: PRODUCT_VERSION,
          runtime: state.updates?.current.runtime ?? "",
          mcp: state.updates?.current.mcp ?? "",
        }}
        open={updateNotice.open}
        busy={updateNotice.busy}
        failed={updateNotice.failed}
        onDismiss={(action) => void updateNotice.dismiss(action)}
        onCloseOnce={updateNotice.closeOnce}
        onPresenceChange={setUpdatePresent}
      />
      <Modal
        open={settings}
        onClose={() => setSettings(false)}
        onPresenceChange={setSettingsPresent}
        label={t("连接与设置")}
        className="settings-modal"
      >
        <div className="modal-heading">
          <h2>{t("设置")}</h2>
          <button
            className="icon-button"
            aria-label={t("关闭设置")}
            onClick={() => setSettings(false)}
          >
            <X size={18} />
          </button>
        </div>
        <div
          className="settings-tabs"
          style={
            {
              "--settings-tab-count": settingsTabs.length,
              "--settings-tab-index": settingsTabs.findIndex(
                (tab) => tab.id === settingsTab,
              ),
            } as React.CSSProperties
          }
          role="tablist"
          aria-label={t("设置分类")}
          onKeyDown={(e) => {
            if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key))
              return;
            e.preventDefault();
            const current = settingsTabs.findIndex(
              (tab) => tab.id === settingsTab,
            );
            const index =
              e.key === "Home"
                ? 0
                : e.key === "End"
                  ? settingsTabs.length - 1
                  : (current +
                      (e.key === "ArrowRight" ? 1 : -1) +
                      settingsTabs.length) %
                    settingsTabs.length;
            const next = settingsTabs[index].id;
            setSettingsTab(next);
            e.currentTarget
              .querySelector<HTMLButtonElement>(`#settings-${next}-tab`)
              ?.focus();
          }}
        >
          <span className="settings-tab-indicator" aria-hidden="true" />
          {settingsTabs.map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              id={`settings-${tab.id}-tab`}
              aria-controls={`settings-${tab.id}-panel`}
              aria-selected={settingsTab === tab.id}
              tabIndex={settingsTab === tab.id ? 0 : -1}
              onClick={() => setSettingsTab(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>
        {error && (
          <p role="alert" className="settings-error">
            {serviceText(error)}
          </p>
        )}
        <div
          className="settings-panel"
          role="tabpanel"
          id="settings-general-panel"
          aria-labelledby="settings-general-tab"
          tabIndex={0}
          hidden={settingsTab !== "general"}
        >
          <div className="settings-intro">
            <span className="settings-symbol" aria-hidden="true">
              <Settings2 size={21} />
            </span>
            <div>
              <h3>{t("工作区偏好")}</h3>
              <p>
                {t(
                  "普通设置保存在本地服务目录的 settings.json，重装插件也会保留。",
                )}
              </p>
            </div>
          </div>
          <label className="language-picker settings-preference-row">
            <span>{t("界面语言")}</span>
            <Select
              label={t("界面语言")}
              value={locale}
              onChange={changeLanguage}
              options={LOCALES.map((item) => ({
                value: item.id,
                label: item.name,
              }))}
            />
          </label>
          <label className="language-picker settings-preference-row">
            <span>{t("设计风格偏好")}</span>
            <Select
              label={t("设计风格偏好")}
              value={designPreference}
              onChange={(v) =>
                hostSettings.update({ designPreference: v as StylePreference })
              }
              options={[
                { value: "auto", label: t("由 AI 判断") },
                { value: "wireframe", label: t("纯原型") },
                { value: "visual", label: t("彩色 UI") },
              ]}
            />
          </label>
          <p className="settings-note">
            {t("优先遵循本次需求和原稿，未指定时参考此偏好。")}
          </p>
          {embedded && (
            <fieldset className="size-picker">
              <legend>{t("插件窗口")}</legend>
              <div>
                <button
                  onClick={() =>
                    pluginWindow.resize(
                      DEFAULT_WINDOW_SIZE.width,
                      DEFAULT_WINDOW_SIZE.height,
                    )
                  }
                >
                  <Minimize2 size={15} />
                  {t("紧凑 ")}
                  <small>
                    {DEFAULT_WINDOW_SIZE.width} × {DEFAULT_WINDOW_SIZE.height}
                  </small>
                </button>
                <button
                  onClick={() =>
                    pluginWindow.resize(
                      WIDE_WINDOW_SIZE.width,
                      WIDE_WINDOW_SIZE.height,
                    )
                  }
                >
                  <Maximize2 size={15} />
                  {t("宽屏 ")}
                  <small>
                    {WIDE_WINDOW_SIZE.width} × {WIDE_WINDOW_SIZE.height}
                  </small>
                </button>
              </div>
              <p>{t("右下角可拖拽调整，选中缩放柄后可用方向键微调。")}</p>
            </fieldset>
          )}
          <p className="settings-note">{t("主题即时生效，随时可以切换。")}</p>
          <fieldset className="theme-picker">
            <legend>{t("界面主题")}</legend>
            {THEMES.map((palette) => (
              <button
                key={palette.id}
                type="button"
                aria-label={t(palette.name)}
                aria-pressed={theme === palette.id}
                onClick={() => changeTheme(palette.id)}
                style={themeVariables(palette) as React.CSSProperties}
              >
                <span className="theme-swatch" aria-hidden="true">
                  <i />
                  <i />
                  <i />
                </span>
                <span className="theme-name">
                  {t(palette.name)}
                  {theme === palette.id && <Check size={12} />}
                </span>
                <small>{t(palette.description)}</small>
              </button>
            ))}
          </fieldset>
          <BuildInfo state={state} />
          <UpdateSettings
            state={state.updates}
            connected={connected}
            busy={updateCheck.busy}
            failed={updateCheck.failed}
            onCheck={() =>
              void updateCheck.check().then((result) => {
                const release = result?.cache?.history[0];
                if (
                  result?.status === "ready" &&
                  release &&
                  releaseUpdates(release, {
                    plugin: PRODUCT_VERSION,
                    ...result.current,
                  }).length
                ) {
                  setSettings(false);
                  updateNotice.show(release);
                }
              })
            }
            onDetails={() => {
              const release = state.updates?.cache?.history[0];
              if (release) {
                setSettings(false);
                updateNotice.show(release);
              }
            }}
          />
        </div>
        <div
          className="settings-panel"
          role="tabpanel"
          id="settings-mcp-panel"
          aria-labelledby="settings-mcp-tab"
          tabIndex={0}
          hidden={settingsTab !== "mcp"}
        >
          <div className="settings-intro">
            <span className="settings-symbol" aria-hidden="true">
              <Plug size={21} />
            </span>
            <div>
              <h3>{t("MCP 配置")}</h3>
              <p>{t("查看本地服务与 Figma 的连接情况。")}</p>
            </div>
          </div>
          <label>
            {t("本地服务地址")}
            <input readOnly value={endpoint} />
          </label>
          <div className="connection-status" aria-label={t("连接状态详情")}>
            <div>
              <span>{t("本地服务")}</span>
              <strong>{connected ? t("已连接") : t("未连接")}</strong>
            </div>
            <div>
              <span>Figma Bridge · MCP</span>
              <strong>
                {canGenerate
                  ? `${selectedTarget?.fileName} / ${selectedTarget?.pageName}`
                  : embedded
                    ? contextError || t("等待画布连接")
                    : t("未连接插件")}
              </strong>
            </div>
          </div>
          {connectionHint && <p className="settings-note">{connectionHint}</p>}
          {!connected && (
            <div className="setup-help">
              {t("在项目目录启动本地服务：")}
              <code>pnpm start</code>
              {t("启动后会自动连接。")}
            </div>
          )}
          {!embedded && state.targets.length > 0 && (
            <label>
              {t("目标 Figma 文件")}
              <Select
                label={t("目标 Figma 文件")}
                value={selectedTarget?.instanceId ?? ""}
                onChange={setTargetId}
                options={state.targets.map((t) => ({
                  value: t.instanceId,
                  label: `${t.fileName} / ${t.pageName}`,
                }))}
              />
            </label>
          )}
          <div className="settings-foot">
            <button
              className="primary-button"
              disabled={checking}
              onClick={() => void recheck()}
            >
              {checking ? t("检测中…") : t("重新检测")}{" "}
              <ArrowUpRight size={15} />
            </button>
          </div>
          <McpInstallation
            info={state.mcpInstallation}
            defaultEngine={engine}
          />
        </div>
        <div
          className="settings-panel"
          role="tabpanel"
          id="settings-engines-panel"
          aria-labelledby="settings-engines-tab"
          tabIndex={0}
          hidden={settingsTab !== "engines"}
        >
          <EngineSettingsPanel
            statuses={state.engines ?? []}
            profiles={state.apiAssistants ?? []}
            settings={state.engineSettings ?? { binaries: {} }}
            defaultEngine={enginePreferences.defaultEngine}
            busy={running || sending}
            connected={connected}
            onDefault={(value) =>
              saveEnginePreferences({
                defaultEngine: value,
              })
            }
            api={api}
            onUpdate={(result) =>
              setState((previous) => ({ ...previous, ...result }))
            }
          />
        </div>
        <div
          className="settings-panel"
          role="tabpanel"
          id="settings-skills-panel"
          aria-labelledby="settings-skills-tab"
          tabIndex={0}
          hidden={settingsTab !== "skills"}
        >
          <SkillsSettings
            library={state.skillLibrary}
            connected={connected}
            api={api}
          />
        </div>
        <div
          className="settings-panel"
          role="tabpanel"
          id="settings-preview-panel"
          aria-labelledby="settings-preview-tab"
          hidden={settingsTab !== "preview"}
        >
          <PreviewSettingsPanel
            prefs={prefs}
            call={callPreview}
            change={(preview) => hostSettings.update({ preview })}
          />
        </div>
      </Modal>
      <Modal
        open={Boolean(switchEngine)}
        onClose={() => setSwitchEngine(undefined)}
        onPresenceChange={setSwitchPresent}
        busy={switching}
        className="history-modal engine-handoff"
        label={t("切换 AI 助手")}
      >
        <h2>
          {t(
            "用 {0} 继续",
            engineName(switchEngine ?? engine, state.apiAssistants),
          )}
        </h2>
        <p>
          {t(
            "将新建关联对话，携带最近的对话摘要、附件和当前设计。原对话保留，不同助手的原生历史不互通。",
          )}
        </p>
        <div className="dialog-actions">
          <button
            disabled={switching}
            onClick={() => setSwitchEngine(undefined)}
          >
            {t("取消")}
          </button>
          <button
            className="primary-button"
            disabled={switching || running}
            onClick={() => void handoff()}
          >
            {switching ? t("处理中…") : t("创建关联对话")}
          </button>
        </div>
      </Modal>
    </div>
  );
}
function RunView({
  run,
  previewCard,
  callPreview,
  retryPreview,
  sessionId,
  focus,
  focusReference,
  approve,
}: {
  run: Run;
  previewCard?: React.ReactNode;
  callPreview: (params: Record<string, unknown>) => Promise<any>;
  retryPreview?: () => void;
  sessionId: string;
  focus: (ids: string[]) => void;
  focusReference: (reference: SelectionReference) => void;
  approve: (data: any) => void;
}) {
  const derived = useMemo(() => {
    const messages = new Map<
        string,
        {
          text: string;
          phase?: string;
        }
      >(),
      thoughts = new Map<string, string>(),
      activities = new Map<string, any>(),
      outputs = new Map<string, string>(),
      toolProgress = new Map<string, string>();
    let plan: any[] = [];
    let latest = "";
    const canvases: any[] = [];
    const loadedSkills = new Map<string, any>();
    const approvals = new Map<string, any>();
    let diff = "";
    for (const event of run.events) {
      const d = event.data;
      if (event.kind === "message.delta") {
        const m = messages.get(d.itemId) ?? { text: "" };
        messages.set(d.itemId, { ...m, text: m.text + (d.text ?? "") });
      }
      if (event.kind === "message.completed")
        messages.set(d.itemId, { text: d.text, phase: d.phase });
      if (event.kind === "reasoning.delta")
        thoughts.set(d.itemId, (thoughts.get(d.itemId) ?? "") + (d.text ?? ""));
      if (event.kind === "reasoning.completed" && d.text)
        thoughts.set(d.itemId, d.text);
      if (event.kind === "reasoning.part" && thoughts.has(d.itemId))
        thoughts.set(d.itemId, thoughts.get(d.itemId) + "\n\n");
      if (event.kind === "command.output")
        outputs.set(
          d.itemId,
          ((outputs.get(d.itemId) ?? "") + (d.text ?? "")).slice(-16000),
        );
      if (event.kind === "tool.progress")
        toolProgress.set(d.itemId, d.message ?? "");
      if (event.kind === "activity") {
        activities.set(d.itemId, {
          ...activities.get(d.itemId),
          ...Object.fromEntries(
            Object.entries(d).filter(([, value]) => value !== undefined),
          ),
        });
        if (d.output) outputs.set(d.itemId, d.output);
      }
      if (event.kind === "plan") plan = d.plan ?? [];
      if (event.kind === "status") latest = d.message;
      if (event.kind === "canvas") canvases.push(d);
      if (event.kind === "skill.loaded") loadedSkills.set(d.id, d);
      if (event.kind === "approval") approvals.set(d.key, d);
      if (event.kind === "approval.resolved") approvals.delete(d.key);
      if (event.kind === "diff") diff = d.diff;
    }
    const screens = [
      ...new Map(
        canvases.flatMap((c) => c.result?.screens ?? []).map((s) => [s.id, s]),
      ).values(),
    ];
    return {
      messages: [...messages.values()],
      thoughts: [...thoughts.values()],
      activities: [...activities.values()].map((a, index, list) => {
        if (a.status !== "failed" || !a.tool || a.type === "commandExecution")
          return a;
        const retry = list
          .slice(index + 1)
          .reverse()
          .find((v: any) => v.tool === a.tool && v.itemId !== a.itemId);
        return {
          ...a,
          retry:
            retry?.status === "completed"
              ? "returned"
              : retry?.status === "inProgress"
                ? "retrying"
                : undefined,
        };
      }),
      outputs,
      toolProgress,
      loadedSkills: [...loadedSkills.values()],
      plan,
      latest,
      screens,
      approvals: [...approvals.values()],
      diff,
    };
  }, [run.events]);
  const busy = run.status === "running";
  return (
    <article className="run">
      <div className="user-message">
        {run.prompt}
        <SelectionReferences
          items={run.selectionReferences ?? []}
          focus={focusReference}
        />
        {Boolean(run.attachments?.length) && (
          <MessageAttachments
            items={run.attachments!}
            url={(a) =>
              `${endpoint}/api/attachment?${new URLSearchParams({ sessionId, runId: run.id, id: a.id })}`
            }
          />
        )}
      </div>
      <div className="assistant-message">
        <div className="assistant-heading">
          <Logo busy={busy} />
          <strong>{t(PRODUCT_LABEL)}</strong>
          <span>{engineName(run.engine ?? "codex", [], run.engineName)}</span>
          {run.mode === "plan" && <span>{t("需求与方案")}</span>}
          {run.project ? (
            <span title={run.project.title}>
              {run.project.output === "figma"
                ? "Figma"
                : run.project.output === "html"
                  ? "HTML"
                  : "Figma + HTML"}
            </span>
          ) : (
            run.preview && <span>HTML</span>
          )}
          {run.outputStyle && (
            <span>{t(outputStyleLabels[run.outputStyle])}</span>
          )}
        </div>
        <TaskProgress run={run} />
        <PreflightEvidence run={run} />
        <Evidence run={run} />
        {run.events
          .filter((e) => e.kind === "design.applied")
          .slice(-1)
          .map((e) => (
            <DesignSystemCard key={e.id} contract={e.data} />
          ))}
        {derived.loadedSkills.length > 0 && (
          <details className="loaded-skills">
            <summary>
              <Layers size={12} aria-hidden="true" />
              <span>{t("已读取 {0} 个技能", derived.loadedSkills.length)}</span>
              <ChevronDown
                size={12}
                className="loaded-skills-chevron"
                aria-hidden="true"
              />
            </summary>
            <ul
              className="loaded-skills-list"
              aria-label={t("本次已读取的技能")}
              tabIndex={0}
            >
              {derived.loadedSkills.map((skill) => (
                <li
                  key={skill.id}
                  title={`${skill.repository} · ${skill.revision}`}
                >
                  <span className="loaded-skill-name">{skill.name}</span>
                  <span className="loaded-skill-source">
                    {skill.cacheHit ? t("本地缓存") : t("已下载")}
                  </span>
                </li>
              ))}
            </ul>
          </details>
        )}
        <details className="thought-card" open={busy ? true : undefined}>
          <summary>
            {busy ? (
              <LoaderCircle size={15} className="spin" />
            ) : run.status === "completed" ? (
              <Check size={15} />
            ) : (
              <Square size={13} />
            )}
            <span>
              {busy
                ? progressLabel(run)
                : run.status === "completed"
                  ? t("查看思考摘要与执行过程")
                  : run.status === "interrupted"
                    ? t("任务已停止")
                    : t("任务未完成")}
            </span>
            <ChevronDown size={14} />
          </summary>
          <div className="thought-body">
            {derived.plan.length > 0 && (
              <ol className="plan-list">
                {derived.plan.map((p: any, i: number) => (
                  <li key={i}>
                    <span className={`plan-dot ${p.status}`} />
                    {p.step}
                  </li>
                ))}
              </ol>
            )}
            {derived.thoughts.map((t, i) => (
              <div className="reasoning" key={i}>
                <Brain size={14} />
                <Markdown>{t}</Markdown>
              </div>
            ))}
            {derived.activities.map((a) => (
              <div className="activity-record" key={a.itemId}>
                <div className="activity">
                  {a.retry === "returned" ? (
                    <Check className="tool-fixed" size={13} />
                  ) : a.retry === "retrying" ? (
                    <LoaderCircle className="spin tool-pending" size={13} />
                  ) : a.status === "inProgress" ? (
                    <LoaderCircle size={13} className="spin" />
                  ) : a.status === "failed" ? (
                    <CircleAlert size={13} />
                  ) : (
                    <Check size={13} />
                  )}
                  <span title={a.tool}>
                    {a.type === "commandExecution"
                      ? t("命令 · {0}", a.command ?? a.tool ?? "")
                      : a.type === "fileChange"
                        ? t("更新本地文件")
                        : toolLabel(a.tool) || t("正在调用工具")}
                  </span>
                  <small>
                    {Number.isFinite(a.durationMs) &&
                      a.durationMs > 0 &&
                      (a.durationMs < 1000
                        ? a.durationMs + " ms"
                        : (a.durationMs / 1000).toFixed(1) + " s")}{" "}
                    {a.retry === "returned"
                      ? t("后续调用成功")
                      : a.retry === "retrying"
                        ? t("正在重试")
                        : a.status === "inProgress"
                          ? t("执行中")
                          : a.status === "failed"
                            ? t("失败")
                            : t("已返回")}
                  </small>
                </div>
                {derived.toolProgress.get(a.itemId) && (
                  <p className="tool-progress">
                    {derived.toolProgress.get(a.itemId)}
                  </p>
                )}
                {derived.outputs.get(a.itemId) && (
                  <details className="command-log">
                    <summary>
                      {t(
                        a.type === "commandExecution"
                          ? "查看命令输出"
                          : "查看工具输出",
                      )}
                      {typeof a.exitCode === "number"
                        ? t(" \u00B7 退出码 {0}", a.exitCode)
                        : ""}
                    </summary>
                    <pre>{derived.outputs.get(a.itemId)}</pre>
                  </details>
                )}
                {a.error && (
                  <details
                    className={
                      "command-log tool-details " +
                      (a.retry === "returned"
                        ? "tool-fixed"
                        : busy || a.retry === "retrying"
                          ? "tool-pending"
                          : run.status === "failed"
                            ? "run-error"
                            : "tool-notice")
                    }
                  >
                    <summary>{t("查看技术详情")}</summary>
                    <pre>
                      {typeof a.error === "string"
                        ? a.error
                        : a.error.message || t("工具执行失败")}
                    </pre>
                  </details>
                )}
              </div>
            ))}
            {!derived.activities.length &&
              !derived.thoughts.length &&
              !derived.plan.length && (
                <p className="status-text">
                  {busy
                    ? serviceText(derived.latest) || t("任务已记录")
                    : run.status === "completed"
                      ? t("任务已完成，本轮没有额外的公开摘要或工具记录。")
                      : run.status === "interrupted"
                        ? t("任务已停止。")
                        : t("任务未完成，请查看下方错误信息。")}
                </p>
              )}
            <div className="summary-note">
              {derived.thoughts.length
                ? t("公开思考摘要与实际执行记录")
                : busy
                  ? t("等待公开摘要；收到的执行事件会实时显示")
                  : t("本轮未返回公开思考摘要，以上为实际执行记录")}
            </div>
          </div>
        </details>
        {derived.messages.map((m, i) => (
          <div
            key={i}
            className={`markdown ${m.phase === "commentary" ? "commentary" : ""}`}
          >
            <Markdown>{m.text}</Markdown>
          </div>
        ))}
        {derived.screens.length > 0 && (
          <div className="result-cards">
            {derived.screens.map((s: any) => (
              <button
                key={s.id}
                className="result-card"
                title={s.title}
                onClick={() => focus([s.id])}
              >
                <div className="result-icon">
                  <FileText size={15} aria-hidden="true" />
                </div>
                <div className="result-copy">
                  <strong>{s.title}</strong>
                  <span>{t("Figma 可编辑画板")}</span>
                </div>
                <ArrowUpRight size={14} aria-hidden="true" />
              </button>
            ))}
          </div>
        )}
        {run.preview && (
          <PreviewSteps
            run={run}
            call={callPreview}
            sessionId={sessionId}
            retry={retryPreview}
          />
        )}
        {previewCard}
        {derived.diff && (
          <details className="diff">
            <summary>{t("查看文件改动")}</summary>
            <pre>{derived.diff}</pre>
          </details>
        )}
        {busy &&
          derived.approvals.map((a) => (
            <Approval key={a.key} data={a} approve={approve} />
          ))}
        {run.error && <p className="run-error">{serviceText(run.error)}</p>}
        {busy && (
          <div className="typing">
            <i />
            <i />
            <i />
          </div>
        )}
      </div>
    </article>
  );
}
function Approval({ data, approve }: { data: any; approve: (v: any) => void }) {
  const [answers, setAnswers] = useState<Record<string, string>>({});
  return (
    <div className="approval">
      <strong>
        {data.method.includes("requestUserInput")
          ? t("需要补充一点信息")
          : data.method === "mcpServer/elicitation/request"
            ? t("Figma 操作需要确认")
            : t("设计助手请求执行权限")}
      </strong>
      {data.method === "mcpServer/elicitation/request" && (
        <>
          <p>{data.params.message}</p>
          {data.params._meta?.tool_params && (
            <details>
              <summary>{t("查看操作参数")}</summary>
              <pre>
                {JSON.stringify(data.params._meta.tool_params, null, 2)}
              </pre>
            </details>
          )}
          <p>{t("仅授权这一次调用。")}</p>
        </>
      )}
      {data.params.questions?.map((q: any) => (
        <label key={q.id}>
          {q.question}
          <input
            value={answers[q.id] ?? ""}
            onChange={(e) => setAnswers({ ...answers, [q.id]: e.target.value })}
          />
        </label>
      ))}
      {data.method.startsWith("agent/") && (
        <>
          <p>{data.params.message}</p>
          {data.params.input && (
            <details>
              <summary>{t("查看操作参数")}</summary>
              <pre>{JSON.stringify(data.params.input, null, 2)}</pre>
            </details>
          )}
        </>
      )}
      {data.params.command && <pre>{data.params.command}</pre>}
      <div>
        {data.params.options ? (
          <>
            {data.params.options
              .filter(
                (o: any) => !["allow_always", "reject_always"].includes(o.kind),
              )
              .map((o: any) => (
                <button
                  key={o.optionId}
                  onClick={() =>
                    approve({ key: data.key, optionId: o.optionId })
                  }
                >
                  {o.name === "Allow once"
                    ? t("允许本次")
                    : o.name === "Reject"
                      ? t("拒绝")
                      : o.name}
                </button>
              ))}
            <button onClick={() => approve({ key: data.key, accept: false })}>
              {t("取消")}
            </button>
          </>
        ) : data.method.includes("requestUserInput") ? (
          <button onClick={() => approve({ key: data.key, answers })}>
            {t("提交回答")}
          </button>
        ) : (
          <>
            <button onClick={() => approve({ key: data.key, accept: false })}>
              {t("拒绝")}
            </button>
            <button onClick={() => approve({ key: data.key, accept: true })}>
              {t("允许本次")}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
