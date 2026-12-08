export const LOCALES = [
  { id: "en", name: "English" },
  { id: "zh-CN", name: "简体中文" },
  { id: "ja", name: "日本語" },
  { id: "zh-TW", name: "繁體中文（台灣）" },
  { id: "ru", name: "Русский" },
  { id: "fr", name: "Français" },
] as const;
export type Locale = (typeof LOCALES)[number]["id"];
export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && LOCALES.some((item) => item.id === value);
}
export function normalizeLocale(value: unknown): Locale {
  return isLocale(value) ? value : "en";
}
