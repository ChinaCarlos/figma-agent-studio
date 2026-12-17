import { t } from "./i18n";
import type { PreviewReport } from "../../../shared/src/preview-report";

const labels: Record<string, string> = {
  get_capabilities: "检查可用能力",
  get_tool_guide: "查询工具用法",
  validate_design: "预检设计稿",
  patch_design_draft: "修正设计草稿",
  get_design_contract: "读取项目设计规范",
  update_design_contract: "调整项目设计规范",
  inspect_design_styles: "统计画面样式",
  get_component_specs: "读取组件样式",
  preview_design_changes: "预检图层改动",
  apply_design_patch: "局部更新图层",
  begin_design_task: "确定项目和交付内容",
  get_preview_status: "检查已有预览和服务",
  inspect_preview_source: "识别选区中的画板",
  read_preview_source: "读取页面、弹窗和图层",
  read_preview: "读取已保存的预览",
  validate_preview: "校验控件、跳转和弹窗",
  create_preview_from_selection: "从选区生成交互预览",
  create_preview: "生成交互预览",
  update_preview: "更新预览版本",
  sync_preview_from_figma: "从 Figma 更新",
  set_preview_data: "更新模拟数据",
  set_preview_scenario: "切换模拟场景",
  get_screenshot: "读取画面截图",
  get_selection: "读取所选图层",
  get_node: "读取图层属性",
  search_design_skills: "搜索设计技能",
  read_design_skill: "读取设计规范",
  apply_design: "写入 Figma 画板",
  read_design: "读取设计稿",
  refresh_annotations: "更新流程标注",
};
export function toolLabel(raw: unknown) {
  const key = String(raw ?? "").replace(
    /^(?:mcp__figma_studio__|figma_studio[:.]\s*)/,
    "",
  );
  return Object.hasOwn(labels, key) ? t(labels[key]) : key;
}
export const actions: Record<string, string> = {
  menu: "菜单",
  tabs: "标签切换",
  filters: "查询",
  table: "表格",
  confirmation: "确认移除",
  identity: "资料回填",
  upload: "上传",
  add: "新增",
  edit: "编辑",
  delete: "移除",
  batch: "批量移除",
  toggle: "切换状态",
  filter: "搜索",
  navigate: "页面跳转",
  back: "返回",
  close: "取消",
  save: "保存",
  create: "新增",
  remove: "移除",
  confirmRemove: "确认移除",
  query: "查询",
  reset: "重置",
  claim: "领取",
  draw: "抽奖",
  purchase: "购买",
  exchange: "兑换",
  message: "提示",
  feedback: "加载中 / 空态 / 失败重试",
};
export function screenActions(screen: PreviewReport["screens"][number]) {
  return [...new Set(screen.actions.map((a) => t(actions[a] ?? a)))].join(
    " · ",
  );
}
export function reportTitle(report: PreviewReport) {
  const dialogs = report.screens.filter((s) => s.overlay).length;
  return t(
    "{0} 个页面 · {1} 个弹窗 · {2} 个绑定",
    report.screens.length - dialogs,
    dialogs,
    report.controls,
  );
}
export function stepLabel(d: {
  stage?: string;
  tool?: string;
  screens?: number;
  controls?: number;
}) {
  switch (d.stage) {
    case "retry":
      return t("正在检查预览问题");
    case "source":
      return t("已读取 {0} 个画板", d.screens);
    case "valid":
      return t("已校验 {0} 个画板和 {1} 个绑定", d.screens, d.controls);
    default:
      return toolLabel(d.tool) || t("读取画板和控件绑定");
  }
}
