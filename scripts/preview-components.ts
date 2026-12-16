import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { PreviewManager } from "../packages/runtime/src/preview/manager.js";
import {
  validateDesign,
  type DesignNode,
} from "../packages/shared/src/index.js";
import {
  makeSpec,
  previewSettings,
  previewPatch,
  type Control,
} from "../packages/shared/src/preview.js";

// Offline sample rendered through the same validator, theme and bundle as user previews.
const root = process.cwd();
const prefs = previewSettings.parse({});
const manager = new PreviewManager(
  root,
  () => prefs,
  [],
  () => {},
);
const children: DesignNode[] = [];
const controls: Control[] = [];
const add = (
  kind: Control["kind"],
  label: string,
  col: number,
  row: number,
  props: Partial<Control> = {},
  height = 32,
) => {
  const node = kind + "_" + controls.length;
  const x = 40 + col * 366,
    y = 105 + row * 87;
  children.push(
    {
      type: "text",
      key: "label_" + node,
      text: label,
      x,
      y: y - 24,
      width: 302,
      height: 22,
      fontSize: 13,
      color: "#4B5563",
    },
    { type: "frame", key: node, x, y, width: 318, height },
  );
  controls.push({ kind, label, node, screen: "sample", field: node, ...props });
};
children.push({
  type: "text",
  key: "heading",
  text: "运营后台  /  组件验收",
  x: 40,
  y: 22,
  width: 500,
  height: 34,
  fontSize: 22,
  bold: true,
  color: "#1F2937",
});
const options = ["待发布", "已发布", "已结束"];
add("input", "用户编号", 0, 0, { field: "mid" });
add("number", "每日次数", 1, 0, { min: 0 });
add("select", "发布状态", 2, 0, { options });
add("autocomplete", "联想搜索", 0, 1, { options });
add("multiple", "多选状态", 1, 1, { options });
add("radio", "展示渠道", 2, 1, { options: ["全部", "客户端", "网页"] });
add("date", "开始日期", 0, 2);
add("range", "活动区间", 1, 2);
add("datetime", "发布时间", 2, 2);
add("time", "每日提醒", 0, 3);
add("checkbox", "允许重复参加", 1, 3);
add("switch", "展示活动", 2, 3);
add("slider", "完成比例", 0, 4, { field: "percent" });
add("progress", "完成进度", 1, 4, { field: "percent", label: "0" });
add("badge", "正在运行", 2, 4, { tone: "success" });
add(
  "alert",
  "操作提示",
  0,
  5,
  { tone: "warning", message: "当前为模拟数据，仅在本页生效。" },
  40,
);
add("tag", "已通过", 1, 5, { tone: "success" });
add("upload", "选择本地文件", 2, 5, {}, 55);
add("tooltip", "悬停说明", 0, 6, { message: "聚焦时也可查看说明" });
add("popover", "查看说明", 1, 6, { message: "此处可配置活动的展示范围" });
add("dropdown", "分配渠道", 2, 6, { options: ["全量", "测试组"] });
add("button", "保存设置", 0, 7, {
  action: "message",
  message: "已保存模拟设置",
});
add("button", "暂不可用", 1, 7, { disabled: true, action: "message" });
add("popconfirm", "结束活动", 2, 7, {
  tone: "error",
  message: "确定结束活动？",
  action: "message",
  okText: "确认结束",
});
add("textarea", "审核备注", 0, 8, {}, 96);
add("collapse", "配置指南", 1, 8, { message: "展开核对投放条件和日期。" }, 110);
add("identity", "模拟用户", 2, 8, { field: "mid", nameField: "name" }, 70);
const design = validateDesign({
  title: "OP 常用组件验收",
  screens: [
    { key: "sample", title: "常用组件", width: 1130, height: 955, children },
  ],
});
const spec = makeSpec(
  { design },
  prefs,
  "zh-CN",
  previewPatch.parse({
    scene: "op",
    controls,
    rows: [{ mid: "001", name: "测试用户" }],
  }),
  undefined,
  manager.theme(),
);
const dest = resolve(process.argv[2] || "dist/preview/components.html");
writeFileSync(dest, manager.frame(spec));
await manager.dispose();
console.log(dest);
