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
  MoveDownRight,
  Palette,
  FileText,
  Layers,
  LoaderCircle,
  MessageSquare,
  Plus,
  Settings2,
  Sparkles,
  Square,
  Workflow,
  X,
  Plug,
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
import { usePluginWindow } from "./usePluginWindow";
import { useFocusTrap } from "./useFocusTrap";
import { ModeSwitch } from "./ModeSwitch";
import { ConversationHistory } from "./ConversationHistory";

declare const __RUNTIME_URL__: string;
const endpoint = __RUNTIME_URL__;
const embedded = window.parent !== window;
const empty: StudioState = {
  sessions: [],
  groups: [],
  deletedSessions: [],
  targets: [],
  version: "0.1.0",
  skills: [],
};
function savedToken() {
  try {
    return localStorage.getItem("studio-token") || "";
  } catch {
    return "";
  }
}
function savedTheme() {
  try {
    return localStorage.getItem("studio-theme") || "violet";
  } catch {
    return "violet";
  }
}
function post(message: any) {
  if (embedded) window.parent.postMessage({ pluginMessage: message }, "*");
}
function Logo() {
  return (
    <span className="logo" aria-hidden="true">
      <i />
      <i />
      <i />
      <i />
    </span>
  );
}
function App() {
  const [token, setToken] = useState(savedToken),
    [state, setState] = useState<StudioState>(empty),
    [connected, setConnected] = useState(false);
  const [target, setTarget] = useState<Target>(),
    [targetId, setTargetId] = useState(""),
    [selected, setSelected] = useState<string | null>(null);
  const [theme, setTheme] = useState(savedTheme);
  const [input, setInput] = useState(""),
    [mode, setMode] = useState<"design" | "plan">("plan"),
    [settings, setSettings] = useState(false),
    [pair, setPair] = useState("");
  const [error, setError] = useState(""),
    [sending, setSending] = useState(false),
    [sidebar, setSidebar] = useState(false);
  const [historyModal, setHistoryModal] = useState(false);
  const pluginWindow = usePluginWindow(embedded, post);
  const compact = pluginWindow.size.width < 900;
  useEffect(() => setSidebar(false), [compact]);
  const sidebarRef = useRef<HTMLElement>(null),
    settingsRef = useRef<HTMLElement>(null);
  useFocusTrap(settings, settingsRef, () => setSettings(false));
  useFocusTrap(
    sidebar && compact && !settings && !historyModal,
    sidebarRef,
    () => setSidebar(false),
  );
  const modeInitialized = useRef(false);
  const socket = useRef<WebSocket | undefined>(undefined),
    targetRef = useRef(target),
    bottom = useRef<HTMLDivElement>(null),
    textArea = useRef<HTMLTextAreaElement>(null);
  targetRef.current = target;
  const session = state.sessions.find((s) => s.id === selected);
  useEffect(() => {
    if (selected && !state.sessions.some((s) => s.id === selected)) {
      setSelected(null);
      setInput("");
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
  const effectiveMode = canGenerate ? mode : "plan";
  const running = Boolean(state.activeRunId);
  const sessionRunning = session?.runs.some((r) => r.status === "running");
  async function api(path: string, body?: any, auth = token) {
    const response = await fetch(endpoint + path, {
      method: body === undefined ? "GET" : "POST",
      headers: {
        authorization: `Bearer ${auth}`,
        "content-type": "application/json",
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = await response.json();
    if (!response.ok || !data.ok) throw new Error(data.error || "请求失败");
    return data.data;
  }
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);
  function changeTheme(value: string) {
    setTheme(value);
    try {
      localStorage.setItem("studio-theme", value);
    } catch {}
    post({ type: "studio.save-appearance", theme: value });
  }
  function report(error: unknown) {
    setError(error instanceof Error ? error.message : String(error));
  }
  useEffect(() => {
    function message(event: MessageEvent) {
      if (event.source !== window.parent) return;
      const m = event.data?.pluginMessage;
      if (!m) return;
      if (m.type === "studio.context") {
        setTarget(m.target);
        setTargetId(m.target.instanceId);
        if (!modeInitialized.current) {
          setMode("design");
          modeInitialized.current = true;
        }
      }
      if (m.type === "studio.connection") {
        if (m.connection?.token) setToken(m.connection.token);
        if (["violet", "ember", "graphite"].includes(m.connection?.theme))
          setTheme(m.connection.theme);
      }
      if (
        m.type === "bridge.response" &&
        socket.current?.readyState === WebSocket.OPEN
      )
        socket.current.send(encode(m));
    }
    window.addEventListener("message", message);
    post({ type: "studio.ready" });
    return () => window.removeEventListener("message", message);
  }, []);
  useEffect(() => {
    if (!token) return;
    let stopped = false,
      retry: ReturnType<typeof setTimeout>;
    function connect() {
      const ws = new WebSocket(endpoint.replace("http", "ws") + "/ws");
      socket.current = ws;
      ws.binaryType = "arraybuffer";
      ws.onopen = () =>
        ws.send(
          encode({
            type: "hello",
            protocol: 1,
            token,
            target: targetRef.current,
          }),
        );
      ws.onmessage = (event) => {
        let m: any;
        try {
          m = decode(new Uint8Array(event.data));
        } catch {
          return;
        }
        if (m.type === "ready") {
          setConnected(true);
          setError("");
        }
        if (m.type === "state") setState(m.state);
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
      ws.onerror = () => setConnected(false);
      ws.onclose = (event) => {
        setConnected(false);
        if (!stopped && event.code !== 4001) retry = setTimeout(connect, 1800);
        if (event.code === 4001) setError("配对码无效，请打开设置重新连接。");
      };
    }
    connect();
    return () => {
      stopped = true;
      clearTimeout(retry);
      socket.current?.close();
    };
  }, [token, target?.instanceId]);
  useEffect(() => {
    if (target && socket.current?.readyState === WebSocket.OPEN)
      socket.current.send(encode({ type: "target", target }));
  }, [target]);
  useEffect(() => {
    if (bottom.current)
      bottom.current.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [selected, session?.runs.length, session?.runs.at(-1)?.events.length]);
  async function submit() {
    if (!input.trim() || sending || running) return;
    if (!connected) {
      setSettings(true);
      return;
    }
    setSending(true);
    setError("");
    try {
      const result = await api("/api/run", {
        prompt: input,
        mode: effectiveMode,
        sessionId: selected ?? undefined,
        instanceId: selectedTarget?.instanceId,
      });
      setInput("");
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
  async function pairRuntime() {
    try {
      const next = await api("/api/state", undefined, pair.trim());
      setState(next);
      setToken(pair.trim());
      try {
        localStorage.setItem("studio-token", pair.trim());
      } catch {}
      post({ type: "studio.save-connection", token: pair.trim() });
      setSettings(false);
      setPair("");
      setError("");
    } catch (e) {
      report(e);
    }
  }
  async function focus(nodeIds: string[]) {
    if (!session?.target) return;
    try {
      await api("/api/focus", {
        instanceId: session.target.instanceId,
        nodeIds,
      });
    } catch (e) {
      report(e);
    }
  }
  const suggestions = [
    {
      icon: <Layers size={19} />,
      label: "设计一个活动",
      title: "双十一语音房道具商店",
      prompt:
        "帮我设计一个双十一语音房卖道具的 H5 小活动，包含商品列表、购买确认、成功和余额不足弹窗，以及活动规则。使用中文，加上静态流程箭头和操作说明。",
    },
    {
      icon: <Workflow size={19} />,
      label: "梳理用户流程",
      title: "让每一步流转都清晰",
      prompt:
        "帮我设计一个手机验证码登录流程，包含新用户注册、验证码错误和成功状态，并用箭头说明每个按钮的去向。",
    },
    {
      icon: <MousePointer2 size={19} />,
      label: "继续打磨设计",
      title: "从当前选区开始优化",
      prompt:
        "先读取当前 Figma 选区，分析布局和信息层级，再给我一个具体的优化方案。暂时不修改画布。",
    },
  ];
  return (
    <div
      className={`app ${sidebar ? "sidebar-open" : ""} ${pluginWindow.resizing ? "resizing" : ""}`}
      data-layout={compact ? "compact" : "wide"}
    >
      {sidebar && compact && (
        <button
          className="drawer-scrim"
          tabIndex={-1}
          aria-label="关闭对话列表遮罩"
          onClick={() => setSidebar(false)}
        />
      )}
      <aside
        ref={sidebarRef}
        className="sidebar"
        role={compact ? "dialog" : undefined}
        aria-modal={compact && sidebar ? true : undefined}
        aria-label="对话列表"
        inert={settings || historyModal || (compact && !sidebar)}
      >
        <div className="brand">
          <Logo />
          <span>
            Agent Studio<small>设计从对话开始</small>
          </span>
          <button
            className="icon-button drawer-close"
            aria-label="关闭对话列表"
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
            setSidebar(false);
          }}
        >
          <Plus size={17} />
          新建对话
        </button>
        <div className="sidebar-label">工作空间</div>
        <button className="nav-item active" onClick={() => setSidebar(false)}>
          <MessageSquare size={17} />
          设计助手<span className="pill">BETA</span>
        </button>
        <ConversationHistory
          state={state}
          selected={selected}
          connected={connected}
          onSelect={(id) => {
            setSelected(id);
            setSidebar(false);
          }}
          onCommand={async (command) => {
            setState(await api("/api/history", command));
          }}
          onModalChange={setHistoryModal}
        />
        <div className="sidebar-bottom">
          <div className="local-badge">
            <span className={`dot ${connected ? "online" : ""}`} />
            <div>
              本地 Agent
              <small>
                {connected ? "已连接 · Codex CLI" : "等待连接本地服务"}
              </small>
            </div>
            <Plug size={15} />
          </div>
          <button className="nav-item" onClick={() => setSettings(true)}>
            <Settings2 size={17} />
            连接与设置
          </button>
          <div className="version">
            FIGMA AGENT STUDIO <span>0.1</span>
          </div>
        </div>
      </aside>
      <main inert={settings || historyModal || (sidebar && compact)}>
        <header>
          <div className="header-title">
            <button
              className="icon-button mobile-menu"
              aria-label="展开对话列表"
              aria-expanded={sidebar}
              onClick={() => setSidebar(!sidebar)}
            >
              <PanelLeft size={19} />
            </button>
            <span>Agent Studio</span>
            <span className="header-subtitle">设计助手</span>
          </div>
          <div className="header-right">
            <button
              className="local-tag"
              onClick={() => setSettings(true)}
              aria-label={connected ? "查看连接状态" : "连接本地服务设置"}
            >
              <span className={`dot ${connected ? "online" : ""}`} />
              {connected ? "已连接" : "连接"}
            </button>
            {embedded && (
              <button
                className="icon-button"
                aria-label={compact ? "切换宽屏布局" : "切换紧凑布局"}
                title={compact ? "宽屏 960 × 800" : "紧凑 480 × 760"}
                onClick={() =>
                  pluginWindow.resize(compact ? 960 : 480, compact ? 800 : 760)
                }
              >
                {compact ? <Maximize2 size={17} /> : <Minimize2 size={17} />}
              </button>
            )}
            <button
              className="icon-button"
              aria-label="连接与设置"
              onClick={() => setSettings(true)}
            >
              <Settings2 size={17} />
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
                {selectedTarget.selection.length} 个选中
              </span>
            </>
          ) : (
            <>
              <span>{embedded ? "Figma 画布" : "浏览器预览"}</span>
              <span className="context-divider">/</span>
              <span className="context-page">连接 Figma 后可生成图层</span>
            </>
          )}
        </div>
        <div className="conversation" aria-label="设计对话内容">
          {!session ? (
            <div className="welcome">
              <div className="welcome-mark">
                <Logo />
                <span>你的 AI 设计搭档</span>
              </div>
              <h1>
                把想法变成
                <br />
                可编辑的设计<span>。</span>
              </h1>
              <p className="welcome-copy">
                从一句话开始，一起完成页面、弹窗和交互流程。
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
                页面、弹窗与流程标注，在同一个设计空间里。
              </div>
            </div>
          ) : (
            <div className="messages">
              {session.runs.map((run) => (
                <RunView
                  key={run.id}
                  run={run}
                  focus={focus}
                  approve={async (data) => {
                    try {
                      await api("/api/approval", data);
                    } catch (e) {
                      report(e);
                    }
                  }}
                />
              ))}
            </div>
          )}
          <div ref={bottom} />
        </div>
        <div className="composer-area">
          {error && (
            <div className="error-banner" role="alert">
              <span>{error}</span>
              <button
                className="icon-button"
                aria-label="关闭提示"
                onClick={() => setError("")}
              >
                <X size={14} />
              </button>
            </div>
          )}
          <div className="composer">
            <textarea
              ref={textArea}
              aria-label="描述你的设计想法"
              placeholder={
                session
                  ? "继续描述你想调整的地方…"
                  : "描述你的想法，或告诉我想做一个怎样的页面…"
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
                <ModeSwitch
                  mode={effectiveMode}
                  canGenerate={canGenerate}
                  onChange={setMode}
                  disabled={running}
                />
                <span className="model-label">
                  <Sparkles size={12} />
                  Codex
                </span>
              </div>
              {running ? (
                <button
                  className="send-button stop"
                  aria-label="停止任务"
                  onClick={() => void api("/api/stop", {}).catch(report)}
                >
                  <Square size={15} fill="currentColor" />
                </button>
              ) : (
                <button
                  className="send-button"
                  aria-label="发送消息"
                  disabled={!input.trim() || sending}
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
          <div className="composer-caption" id="mode-description" role="status">
            <span>
              {sessionRunning
                ? "Agent 正在处理你的需求"
                : effectiveMode === "design"
                  ? "将创建可编辑图层，并标注交互流转。"
                  : "只讨论方案，不修改画布。"}
            </span>
          </div>
          {!canGenerate && !running && (
            <div className="connect-hint">
              <span>
                {connected
                  ? "在 Figma 中打开并连接插件，即可生成设计。"
                  : "先连接本地服务，开启你的设计对话。"}
              </span>
              <button onClick={() => setSettings(true)}>
                连接设置 <ArrowUpRight size={12} />
              </button>
            </div>
          )}
        </div>
      </main>
      <aside className="inspector" inert={settings || historyModal}>
        <div className="inspector-title">设计上下文</div>
        <div className="context-card">
          <div className="card-icon">
            <Layers size={20} />
          </div>
          <strong>{canGenerate ? "画布已连接" : "等待你的画布"}</strong>
          <p>
            {selectedTarget
              ? `${selectedTarget.fileName} · ${selectedTarget.pageName}`
              : "在 Figma 中打开 Agent Studio，将想法落到真实图层。"}
          </p>
          <span className="mini-label">FIGMA WORKSPACE</span>
        </div>
        <div className="inspector-title next">工作方式</div>
        <div className="how-item">
          <span>01</span>
          <div>
            <strong>聊清楚想法</strong>
            <p>目标、页面和关键操作</p>
          </div>
        </div>
        <div className="how-item">
          <span>02</span>
          <div>
            <strong>看见生成过程</strong>
            <p>计划、思考摘要与执行记录</p>
          </div>
        </div>
        <div className="how-item">
          <span>03</span>
          <div>
            <strong>在画布里继续打磨</strong>
            <p>真实图层，可编辑，可调整</p>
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
      {embedded && (
        <button
          className="resize-handle"
          disabled={settings || historyModal || (sidebar && compact)}
          aria-label="调整插件宽高，拖拽或使用方向键"
          title="拖动调整宽高 · 方向键微调"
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
      {settings && (
        <div className="modal-backdrop" onClick={() => setSettings(false)}>
          <section
            ref={settingsRef}
            role="dialog"
            aria-modal="true"
            aria-label="连接与设置"
            className="settings-modal"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-heading">
              <h2>外观与连接</h2>
              <button
                className="icon-button"
                aria-label="关闭设置"
                onClick={() => setSettings(false)}
              >
                <X size={18} />
              </button>
            </div>
            <p>选择喜欢的外观，连接你自己的设计工作区。</p>
            <fieldset className="theme-picker">
              <legend>界面主题</legend>
              {[
                { id: "violet", name: "紫藤", color: "#7952c8" },
                { id: "ember", name: "橙霞", color: "#d76a44" },
                { id: "graphite", name: "石墨", color: "#636773" },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  aria-pressed={theme === t.id}
                  onClick={() => changeTheme(t.id)}
                >
                  <i style={{ background: t.color }} />
                  <span>{t.name}</span>
                  {theme === t.id && <Check size={13} />}
                </button>
              ))}
            </fieldset>
            {embedded && (
              <fieldset className="size-picker">
                <legend>插件窗口</legend>
                <div>
                  <button onClick={() => pluginWindow.resize(480, 760)}>
                    <Minimize2 size={15} />
                    紧凑 <small>480 × 760</small>
                  </button>
                  <button onClick={() => pluginWindow.resize(960, 800)}>
                    <Maximize2 size={15} />
                    宽屏 <small>960 × 800</small>
                  </button>
                </div>
                <p>右下角可拖拽调整，选中缩放柄后可用方向键微调。</p>
              </fieldset>
            )}
            <label>
              本地服务地址
              <input readOnly value={endpoint} />
            </label>
            <label>
              配对码
              <input
                type="password"
                autoComplete="off"
                aria-label="配对码"
                value={pair}
                onChange={(e) => setPair(e.target.value)}
                placeholder="粘贴本地服务配对码"
              />
            </label>
            <div className="setup-help">
              在项目目录运行 <code>pnpm start</code>，然后读取配对码：
              <code>cat .local/pairing-token</code>
            </div>
            {!embedded && state.targets.length > 0 && (
              <label>
                目标 Figma 文件
                <select
                  value={selectedTarget?.instanceId}
                  onChange={(e) => setTargetId(e.target.value)}
                >
                  {state.targets.map((t) => (
                    <option key={t.instanceId} value={t.instanceId}>
                      {t.fileName} / {t.pageName}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <div className="settings-foot">
              <span>
                <span className={`dot ${connected ? "online" : ""}`} />
                {connected ? "已连接" : "等待连接"}
              </span>
              <button
                className="primary-button"
                disabled={!pair.trim()}
                onClick={() => void pairRuntime()}
              >
                连接本地服务 <ArrowUpRight size={15} />
              </button>
            </div>
            <p className="settings-note">
              这里填写的是本地配对码，无需提供模型 API
              Key。思考摘要仅展示模型实际返回的公开内容。
            </p>
            {error && (
              <p role="alert" className="settings-error">
                {error}
              </p>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
function RunView({
  run,
  focus,
  approve,
}: {
  run: Run;
  focus: (ids: string[]) => void;
  approve: (data: any) => void;
}) {
  const derived = useMemo(() => {
    const messages = new Map<string, { text: string; phase?: string }>(),
      thoughts = new Map<string, string>(),
      activities = new Map<string, any>();
    let plan: any[] = [];
    let latest = "";
    const canvases: any[] = [];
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
      if (event.kind === "activity") activities.set(d.itemId, d);
      if (event.kind === "plan") plan = d.plan ?? [];
      if (event.kind === "status") latest = d.message;
      if (event.kind === "canvas") canvases.push(d);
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
      activities: [...activities.values()],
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
      <div className="user-message">{run.prompt}</div>
      <div className="assistant-message">
        <div className="assistant-heading">
          <Logo />
          <strong>Studio</strong>
          <span>{run.mode === "plan" ? "需求与方案" : "设计与生成"}</span>
        </div>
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
                ? "正在思考与执行"
                : run.status === "completed"
                  ? "查看思考摘要与执行过程"
                  : run.status === "interrupted"
                    ? "任务已停止"
                    : "任务未完成"}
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
              <div className="activity" key={a.itemId}>
                {a.status === "inProgress" ? (
                  <LoaderCircle size={13} className="spin" />
                ) : (
                  <Check size={13} />
                )}
                <span>
                  {a.type === "mcpToolCall"
                    ? `Figma · ${a.tool}`
                    : a.type === "commandExecution"
                      ? `命令 · ${a.command}`
                      : "更新本地文件"}
                </span>
                <small>
                  {a.status === "inProgress"
                    ? "执行中"
                    : a.status === "failed"
                      ? "失败"
                      : "已返回"}
                </small>
              </div>
            ))}
            {!derived.activities.length &&
              !derived.thoughts.length &&
              !derived.plan.length && (
                <p className="status-text">
                  {busy
                    ? derived.latest || "任务已记录"
                    : run.status === "completed"
                      ? "任务已完成，本轮没有额外的公开摘要或工具记录。"
                      : run.status === "interrupted"
                        ? "任务已停止。"
                        : "任务未完成，请查看下方错误信息。"}
                </p>
              )}
            <div className="summary-note">仅展示公开摘要与实际执行事件</div>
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
                onClick={() => focus([s.id])}
              >
                <div className="result-icon">
                  <FileText size={19} />
                </div>
                <div>
                  <strong>{s.title}</strong>
                  <span>Figma 可编辑画板</span>
                </div>
                <ArrowUpRight size={16} />
              </button>
            ))}
          </div>
        )}
        {derived.diff && (
          <details className="diff">
            <summary>查看文件改动</summary>
            <pre>{derived.diff}</pre>
          </details>
        )}
        {busy &&
          derived.approvals.map((a) => (
            <Approval key={a.key} data={a} approve={approve} />
          ))}
        {run.error && <p className="run-error">{run.error}</p>}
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
          ? "需要补充一点信息"
          : "Agent 请求执行权限"}
      </strong>
      {data.params.questions?.map((q: any) => (
        <label key={q.id}>
          {q.question}
          <input
            value={answers[q.id] ?? ""}
            onChange={(e) => setAnswers({ ...answers, [q.id]: e.target.value })}
          />
        </label>
      ))}
      {data.params.command && <pre>{data.params.command}</pre>}
      <div>
        {data.method.includes("requestUserInput") ? (
          <button onClick={() => approve({ key: data.key, answers })}>
            提交回答
          </button>
        ) : (
          <>
            <button onClick={() => approve({ key: data.key, accept: false })}>
              拒绝
            </button>
            <button onClick={() => approve({ key: data.key, accept: true })}>
              允许本次
            </button>
          </>
        )}
      </div>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
