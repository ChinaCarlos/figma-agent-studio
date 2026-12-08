import test from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import ts from "typescript";
import {
  THEMES,
  normalizeTheme,
  themeVariables,
} from "../packages/shared/src/themes";
import { LOCALES, normalizeLocale } from "../packages/shared/src/locales";
import translations from "../packages/figma-plugin/src/ui/translations.json";
import {
  setLocale,
  t,
  serviceText,
} from "../packages/figma-plugin/src/ui/i18n";

function luminance(hex: string) {
  const [r, g, b] = hex
    .slice(1)
    .match(/../g)!
    .map((c) => {
      const value = parseInt(c, 16) / 255;
      return value <= 0.04045
        ? value / 12.92
        : ((value + 0.055) / 1.055) ** 2.4;
    });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string) {
  const values = [luminance(a), luminance(b)].sort((a, b) => b - a);
  return (values[0] + 0.05) / (values[1] + 0.05);
}
test("all palettes preserve readable actions and selected labels", () => {
  assert.equal(THEMES.length, 14);
  for (const theme of THEMES) {
    assert.ok(
      contrast(theme.ink, themeVariables(theme)["--on-action"]) >= 4.5,
      `${theme.id} composer action`,
    );
    assert.ok(
      contrast(theme.action, themeVariables(theme)["--on-action"]) >= 4.5,
      `${theme.id} action`,
    );
    assert.ok(
      contrast(theme.actionHover, themeVariables(theme)["--on-action"]) >= 4.5,
      `${theme.id} hover`,
    );
    assert.ok(
      contrast(theme.ink, theme.soft) >= 4.5,
      `${theme.id} selected label`,
    );
  }
  assert.equal(normalizeTheme("ember"), "ember");
  assert.equal(normalizeTheme("graphite"), "graphite");
  assert.equal(normalizeTheme(undefined), "light");
  assert.equal(normalizeLocale(undefined), "en");
});
test("all UI messages and theme names have six-language coverage and matching placeholders", async () => {
  const required = new Set<string>();
  for (const file of await readdir("packages/figma-plugin/src/ui")) {
    if (!/\.tsx?$/.test(file)) continue;
    const source = ts.createSourceFile(
      file,
      await readFile(`packages/figma-plugin/src/ui/${file}`, "utf8"),
      ts.ScriptTarget.Latest,
      true,
    );
    function visit(node: ts.Node) {
      if (
        ts.isCallExpression(node) &&
        node.expression.getText(source) === "t" &&
        node.arguments[0] &&
        ts.isStringLiteral(node.arguments[0])
      )
        required.add(node.arguments[0].text);
      ts.forEachChild(node, visit);
    }
    visit(source);
  }
  for (const theme of THEMES) {
    required.add(theme.name);
    required.add(theme.description);
  }
  for (const key of required)
    assert.ok(key in translations, `Missing key ${key}`);
  for (const [key, values] of Object.entries(translations)) {
    const placeholders = (key.match(/\{\d+\}/g) || []).sort();
    for (const { id } of LOCALES.filter((x) => x.id !== "zh-CN")) {
      const value = values[id as keyof typeof values];
      assert.ok(value, `${id}: ${key}`);
      assert.deepEqual(
        (value.match(/\{\d+\}/g) || []).sort(),
        placeholders,
        `${id}: ${key}`,
      );
    }
  }
  setLocale("en");
  assert.equal(t("移动 {0} 个对话", 3), "Move 3 chats");
  assert.equal(
    serviceText("正在读取「彩色 UI」所需的 Skills…"),
    "Loading skills for Color UI…",
  );
  assert.equal(
    serviceText("正在连接本地 Codex…"),
    "Connecting to local Codex…",
  );
  assert.equal(
    serviceText("User supplied text — 不要翻译"),
    "User supplied text — 不要翻译",
  );
  setLocale("zh-TW");
  assert.equal(t("本地缓存"), "本機快取");
  setLocale("en");
});
