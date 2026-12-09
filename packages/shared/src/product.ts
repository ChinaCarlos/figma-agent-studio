import packageMetadata from "../../../package.json";

export const PRODUCT_NAME = "Figma Agent Studio";
export const PRODUCT_SHORT_NAME = "Agent Studio";
export const PRODUCT_LABEL = "原型设计助手";
export const PRODUCT_TAGLINE = "从想法到可编辑原型/UI";
export const PRODUCT_VERSION = packageMetadata.version;
export const PRODUCT_RELEASE_LABEL = PRODUCT_VERSION.includes("-")
  ? "Beta 测试版"
  : "正式版";
