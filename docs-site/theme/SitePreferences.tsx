import { useContext, useEffect, useState } from "react";
import {
  ThemeContext,
  useLang,
  useLocation,
  withBase,
} from "@rspress/core/runtime";
import { Moon, Sun, Menu } from "lucide-react";
import { locales, translate } from "./i18n";

export function SitePreferences() {
  const lang = useLang();
  const location = useLocation();
  const { theme, setTheme } = useContext(ThemeContext);
  const [mounted, setMounted] = useState(false);
  // Static HTML and the first client render must agree, even with a saved theme.
  const displayedTheme = mounted ? theme : "dark";
  const t = (text: string) => translate(lang, text);
  useEffect(() => {
    setMounted(true);
    if (!setTheme) return;
    try {
      if (localStorage.getItem("studio-website-theme-v1") !== "initialized") {
        setTheme("dark");
        localStorage.setItem("studio-website-theme-v1", "initialized");
      }
    } catch {
      /* The configured default still applies when storage is blocked. */
    }
  }, [setTheme]);
  const prefix = lang === "en" ? "" : `/${lang}`;
  function switchLanguage(next: string) {
    const page =
      prefix && location.pathname.startsWith(prefix + "/")
        ? location.pathname.slice(prefix.length)
        : location.pathname;
    // Full navigation also works on static hosts and preserves the document route.
    window.location.assign(
      withBase(`${next === "en" ? "" : "/" + next}${page}${location.search}`),
    );
  }
  return (
    <div className="site-preferences">
      <select
        aria-label="Language"
        disabled={!mounted}
        value={lang}
        onChange={(event) => switchLanguage(event.target.value)}
      >
        {locales.map((locale) => (
          <option value={locale.lang} key={locale.lang}>
            {locale.label}
          </option>
        ))}
      </select>
      <button
        type="button"
        disabled={!mounted}
        aria-label={
          displayedTheme === "dark"
            ? "Switch to light theme"
            : "Switch to dark theme"
        }
        onClick={() => setTheme?.(theme === "dark" ? "light" : "dark")}
      >
        {displayedTheme === "dark" ? <Sun size={17} /> : <Moon size={17} />}
      </button>
      <details className="site-mobile-nav">
        <summary aria-label="Navigation">
          <Menu size={18} />
        </summary>
        <nav aria-label="Navigation">
          {[
            ["使用指南", "quick-start"],
            ["Skills", "skills"],
            ["MCP", "mcp"],
            ["参与贡献", "contributing"],
          ].map(([name, slug]) => (
            <a key={slug} href={withBase(`${prefix}/guide/${slug}.html`)}>
              {t(name)}
            </a>
          ))}
          <a href="https://github.com/ChinaCarlos/figma-agent-studio/releases">
            {t("下载")}
          </a>
        </nav>
      </details>
    </div>
  );
}
