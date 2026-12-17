// Retrieval hints only. Never infer tool permissions or deliverables here.
type Domain = "admin" | "app" | "h5";
const domainPatterns: Record<Domain, RegExp> = {
  admin:
    /(?:^|[^a-z0-9])(?:(?:hh[-_ ]?)?op|admin|backoffice)(?![a-z0-9])|后台|後台|管理台|管理画面|管理系统/i,
  app: /(?:^|[^a-z0-9])(?:app|android|ios)(?![a-z0-9])|手机端|移动端|行動端|アプリ/i,
  h5: /(?:^|[^a-z0-9])h5(?![a-z0-9])|活动页|活動頁/i,
};
export function domains(text: string) {
  return (Object.keys(domainPatterns) as Domain[]).filter((key) =>
    domainPatterns[key].test(text),
  );
}
export function skillIntent(raw: string) {
  const excluded = new Set<string>();
  const query = raw
    .normalize("NFKC")
    .toLowerCase()
    .replace(
      /(?:不要|不用|不需要|无需|禁止|别|不|無需|不用再|no |without |do not |don't |sans |без |不要再)\s*(?:生成|做|画|修改|改动?|操作|访问|打开|编辑|写入|变更|动|create|generate|edit|modify|change)?\s*(html|预览|預覽|网页|preview|figma|画布|原型|配色|颜色|色彩|color|流程标注|标注|弹窗|后台|op)\s*/giu,
      (_, word: string) => {
        excluded.add(
          /html|预览|預覽|网页|preview/.test(word)
            ? "preview"
            : /颜色|色彩|配色|color/.test(word)
              ? "color"
              : /后台|op/.test(word)
                ? "admin"
                : word === "弹窗"
                  ? "dialog"
                  : /标注/.test(word)
                    ? "flow"
                    : "figma",
        );
        return " ";
      },
    );
  if (/(?:只|仅)(?:画|生成|做)\s*figma|figma only/.test(query))
    excluded.add("preview");
  const dataOnly =
    /(?:只|仅|僅)(?:改|修改|调整|更新|换|替换)[^。！？\n]{0,20}(?:模拟数据|数据|假数据|mock|样例)|(?:only (?:update|edit|change)|update only).{0,20}(?:mock|data)/i.test(
      query,
    );
  return {
    query,
    excluded,
    domains: domains(query),
    dataOnly,
    wireframe: /灰度|线框|線框|wireframe|gr[ae]yscale/.test(query),
    dialog: /弹窗|弹框|彈窗|对话框|\b(dialog|modal|overlay|popup)s?\b/.test(
      query,
    ),
    flow: /箭头|流程|标注|flow|diagram|連線/.test(query),
    localEdit:
      /(?:只|仅)(?:改|修改|调整|更新|替换)|其余.*(?:不变|原样)|(?:change|edit) only/.test(
        query,
      ),
  };
}
