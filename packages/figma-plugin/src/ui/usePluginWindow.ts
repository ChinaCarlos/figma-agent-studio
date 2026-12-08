import { t } from "./i18n";
import { useEffect, useRef, useState } from "react";
import { clampWindowSize as clampSize } from "../../../shared/src/window-size";
export function usePluginWindow(embedded: boolean, post: (value: any) => void) {
  const [size, setSize] = useState(() => ({
    width: window.innerWidth,
    height: window.innerHeight,
  }));
  const [resizing, setResizing] = useState(false);
  const drag = useRef<{
    x: number;
    y: number;
    width: number;
    height: number;
    last: {
      width: number;
      height: number;
    };
  } | null>(null);
  const animation = useRef(0);
  useEffect(() => {
    const update = () =>
      setSize({ width: window.innerWidth, height: window.innerHeight });
    window.addEventListener("resize", update);
    const observer = new ResizeObserver(update);
    observer.observe(document.documentElement);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", update);
      cancelAnimationFrame(animation.current);
    };
  }, []);
  function resize(width: number, height: number, persist = true) {
    const next = clampSize(width, height);
    if (embedded) post({ type: "studio.resize", ...next, persist });
  }
  function start(event: React.PointerEvent<HTMLButtonElement>) {
    if (!embedded || event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    drag.current = { x: event.screenX, y: event.screenY, ...size, last: size };
    setResizing(true);
  }
  function move(event: React.PointerEvent<HTMLButtonElement>) {
    if (!drag.current) return;
    const start = drag.current;
    start.last = clampSize(
      start.width + event.screenX - start.x,
      start.height + event.screenY - start.y,
    );
    cancelAnimationFrame(animation.current);
    animation.current = requestAnimationFrame(() => {
      if (drag.current)
        resize(drag.current.last.width, drag.current.last.height, false);
    });
  }
  function end(event: React.PointerEvent<HTMLButtonElement>) {
    if (!drag.current) return;
    cancelAnimationFrame(animation.current);
    resize(drag.current.last.width, drag.current.last.height, true);
    drag.current = null;
    setResizing(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId);
  }
  function keyboard(event: React.KeyboardEvent<HTMLButtonElement>) {
    const delta = event.shiftKey ? 40 : 10;
    const directions: Record<string, [number, number]> = {
      ArrowRight: [delta, 0],
      ArrowLeft: [-delta, 0],
      ArrowUp: [0, -delta],
      ArrowDown: [0, delta],
    };
    if (directions[event.key]) {
      event.preventDefault();
      resize(
        size.width + directions[event.key][0],
        size.height + directions[event.key][1],
      );
    }
  }
  return {
    size,
    resizing,
    resize,
    handle: {
      onPointerDown: start,
      onPointerMove: move,
      onPointerUp: end,
      onPointerCancel: end,
      onKeyDown: keyboard,
    },
  };
}
