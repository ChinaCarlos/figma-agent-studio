import { domains, skillIntent } from "./skill-intent.js";
import { create, insertMultiple, search } from "@orama/orama";
import {
  skillStage,
  type SkillHints,
  type SkillInfo,
  type SkillStage,
} from "../../shared/src/skills.js";

type Entry = Omit<SkillInfo, "cached">;
const normalize = (s: string) => s.normalize("NFKC").toLowerCase().trim();
const local = (entry: Entry) => entry.repository.startsWith("local:");
export function parseSkillHints(metadata: unknown): SkillHints | undefined {
  if (!metadata || typeof metadata !== "object") return;
  const props = metadata as Record<string, unknown>;
  const hints: SkillHints = {};
  for (const key of [
    "match",
    "keywords",
    "stages",
    "requires",
    "recommends",
    "conflicts",
    "fallback",
  ] as const) {
    const raw = props["studio-" + key];
    const items =
      typeof raw === "string"
        ? raw.split(/[,，]/)
        : Array.isArray(raw)
          ? raw
          : [];
    const list = [
      ...new Set(
        items
          .slice(0, 16)
          .flatMap((item) =>
            typeof item === "string" && item.trim() && item.length <= 120
              ? [item.trim()]
              : [],
          ),
      ),
    ];
    if (key === "stages") {
      const stages = list.filter(
        (v): v is SkillStage => skillStage.safeParse(v).success,
      );
      if (stages.length) hints.stages = stages;
    } else if (list.length) hints[key] = list;
  }
  return Object.keys(hints).length ? hints : undefined;
}

// Translate common design vocabulary, never skill or repository identifiers.
const synonyms = [
  "color palette colors 配色 色彩 颜色 顏色 カラー couleur цвет",
  "typography font fonts 字体 字體 字号 排版 フォント police шрифт",
  "layout spacing grid 布局 佈局 间距 栅格 レイアウト макет",
  "icon icons 图标 圖標 アイコン icône иконки",
  "component components 组件 組件 コンポーネント composant компонент",
  "brand reference 品牌 规范 規範 参考 參考",
  "wireframe prototype 原型 线框 線框 プロトタイプ прототип",
  "flow diagram 流程 标注 標註 フロー parcours схема",
  "review critique audit 评审 检查 审查 審查 レビュー revue проверка",
  "admin dashboard console 后台 後台 管理台 控制台 管理画面",
  "mobile 手机 手機 移动端 行動端 モバイル мобильный",
  "interaction interactive 交互 互动 互動 インタラクション",
  "preview 预览 預覽 プレビュー aperçu предпросмотр",
  "dialog dialogs modal modals popup overlays 弹窗 弹框 彈窗 对话框 ダイアログ",
  "buttons button 按钮 按鈕 ボタン bouton кнопка",
  "app 应用程式 移动端 手机端 アプリ",
  "approval 审批 审核 審批",
  "wireframe 灰度 线框 線框",
  "table 表格 テーブル tableau таблица",
  "filter filters 筛选 篩選 フィルター filtre фильтр",
].map((group) => group.split(" "));
const stop = new Set(
  "a an the this with are of for to or and on in by use create make using please help me design page 帮我 幫我 帮忙 一个 一个页面 一個 生成 页面 頁面 设计 設計 需要 这个 我们 实现 一下 进行 可以 给我 想要 做个".split(
    " ",
  ),
);
const segmenter = new Intl.Segmenter("zh", { granularity: "word" });
function tokens(input: string) {
  const text = normalize(input);
  const terms = new Set<string>();
  const add = (s: string) => {
    if (s.length > 1 && s.length <= 80 && !stop.has(s)) terms.add(s);
  };
  for (const token of text.match(/[\p{L}\p{N}\p{M}]+/gu) ?? []) {
    if (
      !/[\p{Script=Han}\p{Script=Katakana}\p{Script=Hiragana}]/u.test(token)
    ) {
      add(token);
      continue;
    }
    for (const { segment, isWordLike } of segmenter.segment(token))
      if (isWordLike) add(segment);
    // Keep compounds searchable when the segmenter splits a product name differently.
    for (const group of token.match(/[\p{Script=Han}]+/gu) ?? [])
      for (let i = 0; i + 1 < group.length; i++) add(group.slice(i, i + 2));
    for (const group of synonyms)
      for (const word of group)
        if (/[^\x00-\x7F]/.test(word) && token.includes(word)) add(word);
  }
  return terms;
}
// Orama's default tokenizer expects a single language. Encode pre-segmented
// words losslessly so the same exact-token index can serve mixed scripts.
const encode = (terms: Iterable<string>) =>
  Array.from(terms, (t) => "w" + Buffer.from(t).toString("hex") + "z").join(
    " ",
  );
const stageTerms: Record<SkillStage, string> = {
  plan: "strategy planning requirements",
  structure: "layout structure wireframe grid",
  visual: "visual typography color brand",
  figma: "figma canvas native",
  interaction: "interaction flow states",
  preview: "preview html interactive",
  review: "review critique audit accessibility",
};

export class SkillRegistry {
  readonly byId = new Map<string, Entry>();
  readonly groups = new Map<string, Entry[]>();
  private headlines = new Map<string, Set<string>>();
  private words = new Map<string, Set<string>>();
  private db = create({
    schema: {
      name: "string",
      keywords: "string",
      text: "string",
      path: "string",
    } as const,
  });
  private ready?: Promise<unknown>;
  constructor(entries: Entry[]) {
    for (const entry of entries) {
      if (this.byId.has(entry.id)) continue;
      this.byId.set(entry.id, entry);
      const key = normalize(entry.name);
      const group = this.groups.get(key) ?? [];
      // A later local import overrides the earlier copy. Remote order follows settings.
      if (local(entry)) group.unshift(entry);
      else group.push(entry);
      this.groups.set(key, group);
    }
  }
  preferred(name: string) {
    return this.groups.get(normalize(name))?.[0];
  }
  private async build() {
    const documents = Array.from(this.groups.values(), ([entry]) => {
      const name = tokens(entry.name);
      this.headlines.set(entry.id, name);
      const keywords = tokens(
        [...(entry.hints?.keywords ?? []), ...(entry.hints?.match ?? [])].join(
          " ",
        ),
      );
      const text = tokens(entry.description);
      const path = tokens(entry.path.replace(/SKILL\.md$/i, ""));
      this.words.set(
        entry.id,
        new Set([...name, ...keywords, ...text, ...path]),
      );
      return {
        id: entry.id,
        name: encode(name),
        keywords: encode(keywords),
        text: encode(text),
        path: encode(path),
      };
    });
    if (documents.length) await insertMultiple(this.db, documents);
  }
  async rank(query: string, stage?: SkillStage) {
    this.ready ??= this.build();
    await this.ready;
    const intent = skillIntent(query);
    const direct = new Set([...tokens(intent.query)].slice(0, 40));
    // A compound admin name can identify the domain without yielding a standalone search token.
    if (intent.domains.includes("admin") && !intent.excluded.has("admin"))
      direct.add("op");
    const expanded = new Set(direct);
    for (const group of synonyms)
      if (group.some((w) => direct.has(w)))
        for (const word of group) expanded.add(word);
    const exact = this.preferred(query);
    const scores = new Map<string, number>();
    if (expanded.size) {
      const results = await search(this.db, {
        term: encode(expanded),
        limit: this.groups.size,
        boost: { name: 3, keywords: 4, text: 1, path: 0.5 },
      });
      for (const hit of results.hits) scores.set(hit.id, hit.score);
    }
    const stageWords = stage ? stageTerms[stage].split(" ") : [];
    const ranked = [];
    for (const [entry, ...others] of this.groups.values()) {
      const scope = entry.hints?.match;
      if (
        query.trim() &&
        scope?.length &&
        exact !== entry &&
        !scope.some((k) => normalize(intent.query).includes(normalize(k))) &&
        !normalize(query).includes(normalize(entry.name))
      )
        continue;
      if (query.trim() && !scores.has(entry.id) && exact !== entry) continue;
      const words = this.words.get(entry.id)!;
      const matched = [...expanded].filter((word) => words.has(word));
      const headline = this.headlines.get(entry.id)!;
      const affinity = stageWords.filter((w) => headline.has(w)).length;
      const isPreview =
        headline.has("preview") ||
        headline.has("html") ||
        entry.hints?.stages?.join() === "preview";
      const domain = domains(entry.name);
      const mismatched =
        domain.length &&
        intent.domains.length &&
        !domain.some((d) => intent.domains.includes(d));
      const name = normalize(entry.name);
      const isDialog =
        /(?:^|[-_ ])(?:dialogs?|modals?|overlays?|popups?)(?:[-_ ]|$)/.test(
          name,
        );
      const visual =
        headline.has("color") ||
        headline.has("palette") ||
        headline.has("theming");
      if (
        exact !== entry &&
        (mismatched ||
          (domain.includes("admin") && intent.excluded.has("admin")) ||
          (intent.excluded.has("preview") && isPreview) ||
          (intent.localEdit && !intent.flow && headline.has("annotations")) ||
          (intent.excluded.has("figma") && headline.has("figma")) ||
          ((intent.excluded.has("color") || intent.wireframe) && visual) ||
          (intent.excluded.has("flow") &&
            (headline.has("flow") || headline.has("annotations"))) ||
          (intent.excluded.has("dialog") && isDialog) ||
          (intent.dataOnly &&
            !isPreview &&
            !headline.has("data") &&
            !headline.has("mock")) ||
          (intent.dialog &&
            /multi[-_ ]?modal|conversational/.test(name) &&
            !/多模态|multi[-_ ]?modal|对话式|conversational/.test(
              intent.query,
            )))
      )
        continue;
      const topical =
        (domain.some((d) => intent.domains.includes(d)) ? 12 : 0) +
        (intent.dialog && isDialog ? 14 : 0) +
        (intent.wireframe && headline.has("wireframe") ? 25 : 0) +
        (intent.flow && headline.has("annotations") ? 14 : 0) -
        (domain.length &&
        !intent.domains.length &&
        !/管理|运营|会员|members?|dashboard/.test(intent.query)
          ? 9
          : 0);
      if (query.trim() && topical < 0 && exact !== entry && matched.length <= 1)
        continue;
      const unrelated = stage && stage !== "preview" && isPreview;
      const explicit = entry.hints?.stages;
      const stageScore =
        stage && explicit?.length && !explicit.includes(stage)
          ? -100
          : unrelated && !explicit?.includes(stage)
            ? -90
            : (stage && explicit?.includes(stage) ? 14 : 0) +
              Math.min(2, affinity) * 12 +
              Math.min(3, stageWords.filter((w) => words.has(w)).length) * 3;
      const score =
        (exact === entry ? 10000 : 0) +
        (scores.get(entry.id) ?? 0) +
        matched.filter((w) => direct.has(w)).length * 3 +
        topical +
        stageScore +
        (local(entry) && query.trim() ? 2 : 0);
      ranked.push({
        entry,
        score: Math.round(score * 100) / 100,
        matched: matched.slice(0, 8),
        alternatives: others.map(({ id, repository, revision }) => ({
          id,
          repository,
          revision,
        })),
      });
    }
    return ranked.sort(
      (a, b) => b.score - a.score || a.entry.name.localeCompare(b.entry.name),
    );
  }
}
