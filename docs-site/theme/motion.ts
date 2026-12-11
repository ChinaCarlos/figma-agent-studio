import { useEffect, useRef, useState, type PointerEvent } from "react";

export function useStudioMotion() {
  const root = useRef<HTMLDivElement>(null);
  const [enabled, setEnabled] = useState(true);
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReduced(media.matches);
    sync();
    media.addEventListener("change", sync);
    try {
      setEnabled(localStorage.getItem("studio-site-motion") !== "off");
    } catch {
      /* Storage can be blocked. */
    }
    return () => media.removeEventListener("change", sync);
  }, []);
  useEffect(() => {
    const container = root.current;
    if (!container) return;
    const sections = container.querySelectorAll<HTMLElement>(
      ".studio-section, .gallery-section, .faq-section, .contribute-section, .hero-stage",
    );
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const section = entry.target as HTMLElement;
          section.dataset.visible = String(entry.isIntersecting);
          if (entry.isIntersecting) section.dataset.revealed = "true";
        }
      },
      { threshold: 0.08 },
    );
    sections.forEach((section) => observer.observe(section));
    return () => observer.disconnect();
  }, []);
  const active = enabled && !reduced;
  function toggle() {
    const next = !enabled;
    setEnabled(next);
    try {
      localStorage.setItem("studio-site-motion", next ? "on" : "off");
    } catch {
      /* Keep this visit usable. */
    }
  }
  function tilt(event: PointerEvent<HTMLElement>) {
    if (!active || event.pointerType !== "mouse") return;
    const element = event.currentTarget;
    const box = element.getBoundingClientRect();
    const x = (event.clientX - box.left) / box.width;
    const y = (event.clientY - box.top) / box.height;
    element.style.setProperty("--tilt-x", `${(0.5 - y) * 9}deg`);
    element.style.setProperty("--tilt-y", `${(x - 0.5) * 12}deg`);
    element.style.setProperty("--spot-x", `${x * 100}%`);
    element.style.setProperty("--spot-y", `${y * 100}%`);
  }
  function reset(event: PointerEvent<HTMLElement>) {
    event.currentTarget.style.setProperty("--tilt-x", "0deg");
    event.currentTarget.style.setProperty("--tilt-y", "0deg");
  }
  return { root, enabled, active, reduced, toggle, tilt, reset };
}
