export const DEFAULT_WINDOW_SIZE = { width: 720, height: 760 };
export const WIDE_WINDOW_SIZE = { width: 1024, height: 800 };
export const MINI_WINDOW_SIZE = { width: 400, height: 52 };
export type WindowMode = "full" | "mini";
export type PluginWindowState = {
  width: number;
  height: number;
  mode: WindowMode;
};

// Width and height always describe the full window, never the mini strip.
export function savedWindowState(value: unknown): PluginWindowState {
  const saved = value as Partial<PluginWindowState> | null | undefined;
  return {
    ...clampWindowSize(saved?.width, saved?.height),
    mode: saved?.mode === "mini" ? "mini" : "full",
  };
}

export function visibleWindowSize(state: PluginWindowState) {
  return state.mode === "mini" ? MINI_WINDOW_SIZE : state;
}
export const WINDOW_LIMITS = {
  minWidth: 360,
  maxWidth: 1600,
  minHeight: 480,
  maxHeight: 1200,
};

export function clampWindowSize(width: unknown, height: unknown) {
  return {
    width: Math.round(
      Math.min(
        WINDOW_LIMITS.maxWidth,
        Math.max(
          WINDOW_LIMITS.minWidth,
          typeof width === "number" && Number.isFinite(width)
            ? width
            : DEFAULT_WINDOW_SIZE.width,
        ),
      ),
    ),
    height: Math.round(
      Math.min(
        WINDOW_LIMITS.maxHeight,
        Math.max(
          WINDOW_LIMITS.minHeight,
          typeof height === "number" && Number.isFinite(height)
            ? height
            : DEFAULT_WINDOW_SIZE.height,
        ),
      ),
    ),
  };
}
