import { useSyncExternalStore } from "react";
import { normalizeLocale, type Locale } from "../../../shared/src/locales";
import translations from "./translations.json";

const messages = translations as Record<
  string,
  Partial<Record<Locale, string>>
>;
let locale: Locale = "en";
try {
  locale = normalizeLocale(localStorage.getItem("studio-language"));
} catch {}
const listeners = new Set<() => void>();
function subscribe(callback: () => void) {
  listeners.add(callback);
  return () => {
    listeners.delete(callback);
  };
}
export function getLocale() {
  return locale;
}
export function useLocale() {
  return useSyncExternalStore(subscribe, getLocale, () => "en" as Locale);
}
export function setLocale(value: unknown) {
  locale = normalizeLocale(value);
  try {
    localStorage.setItem("studio-language", locale);
  } catch {}
  if (typeof document !== "undefined") document.documentElement.lang = locale;
  for (const listener of listeners) listener();
}
export function t(source: string, ...values: unknown[]) {
  const template =
    locale === "zh-CN"
      ? source
      : (messages[source]?.[locale] ?? messages[source]?.en ?? source);
  return template.replace(/\{(\d+)\}/g, (match, index) =>
    index < values.length ? String(values[index]) : match,
  );
}

// Only known host status messages are localized. User text and model output
// never pass through this adapter.
export function serviceText(source: string) {
  if (messages[source]) return t(source);
  for (const [key] of Object.entries(messages)) {
    if (!key.includes("{0}")) continue;
    const pattern = key
      .split(/\{\d+\}/)
      .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
      .join("(.*?)");
    const matched = source.match(new RegExp(`^${pattern}$`, "s"));
    if (matched)
      return t(
        key,
        ...matched
          .slice(1)
          .map((value) => (messages[value] ? t(value) : value)),
      );
  }
  return source;
}
