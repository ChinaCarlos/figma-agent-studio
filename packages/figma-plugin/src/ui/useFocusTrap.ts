import { useEffect, useRef, type RefObject } from "react";
export function useFocusTrap(
  open: boolean,
  ref: RefObject<HTMLElement | null>,
  close: () => void,
) {
  const closeRef = useRef(close);
  closeRef.current = close;
  useEffect(() => {
    if (!open || !ref.current) return;
    const previous = document.activeElement as HTMLElement | null;
    const container = ref.current;
    const controls = () =>
      Array.from(
        container.querySelectorAll<HTMLElement>(
          'button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),a[href],summary,[tabindex="0"]:not([disabled])',
        ),
      ).filter(
        (el) =>
          el.getClientRects().length > 0 && !el.closest('[aria-hidden="true"]'),
      );
    controls()[0]?.focus();
    const key = (event: KeyboardEvent) => {
      // The nested select owns keyboard navigation and its first Escape.
      if (
        event.target instanceof Element &&
        event.target.closest("[data-select-dropdown]")
      )
        return;
      if (event.key === "Escape") {
        event.preventDefault();
        closeRef.current();
        return;
      }
      if (event.key !== "Tab") return;
      const elements = controls(),
        first = elements[0],
        last = elements.at(-1);
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    };
    container.addEventListener("keydown", key);
    return () => {
      container.removeEventListener("keydown", key);
      requestAnimationFrame(() => {
        if (previous?.isConnected && !previous.closest("[inert]"))
          previous.focus();
      });
    };
  }, [open, ref]);
}
