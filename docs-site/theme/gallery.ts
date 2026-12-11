import { useEffect, useRef, useState } from "react";

export const GALLERY_INTERVAL_MS = 5000;
export function useGalleryPlayback(motionEnabled: boolean, count: number) {
  const root = useRef<HTMLElement>(null);
  const [active, setActive] = useState(0);
  const [autoplay, setAutoplay] = useState(true);
  const [visible, setVisible] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [pageVisible, setPageVisible] = useState(true);
  useEffect(() => {
    const element = root.current;
    if (!element) return;
    const observer = new IntersectionObserver(
      ([entry]) => setVisible(entry.isIntersecting),
      { threshold: 0.25 },
    );
    observer.observe(element);
    const sync = () => setPageVisible(document.visibilityState === "visible");
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => {
      observer.disconnect();
      document.removeEventListener("visibilitychange", sync);
    };
  }, []);
  const playing =
    autoplay &&
    motionEnabled &&
    visible &&
    !hovered &&
    !focused &&
    !expanded &&
    pageVisible;
  useEffect(() => {
    if (!playing) return;
    const timer = window.setTimeout(
      () => setActive((index) => (index + 1) % count),
      GALLERY_INTERVAL_MS,
    );
    return () => window.clearTimeout(timer);
  }, [playing, active, count]);
  return {
    root,
    active,
    setActive,
    autoplay,
    setAutoplay,
    playing,
    setHovered,
    setFocused,
    setExpanded,
  };
}
