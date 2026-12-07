export const DEFAULT_WINDOW_SIZE = { width: 480, height: 760 };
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
