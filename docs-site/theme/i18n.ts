import messages from "../generated/messages.json";
export const locales = [
  { lang: "en", label: "English" },
  { lang: "zh", label: "简体中文" },
  { lang: "zh-TW", label: "繁體中文" },
  { lang: "ja", label: "日本語" },
  { lang: "ru", label: "Русский" },
  { lang: "fr", label: "Français" },
];
export function translate(locale: string, source: string, ...values: string[]) {
  const dictionary = messages as Record<string, Record<string, string>>;
  const text =
    locale === "zh"
      ? source
      : (dictionary[locale]?.[source] ?? dictionary.en[source] ?? source);
  return text.replace(
    /\{(\d+)\}/g,
    (match, index) => values[Number(index)] ?? match,
  );
}
