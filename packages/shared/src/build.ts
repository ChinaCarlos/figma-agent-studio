declare const __STUDIO_BUILD__: string;
declare const __STUDIO_TIME__: string;
export const buildId =
  typeof __STUDIO_BUILD__ === "string" ? __STUDIO_BUILD__ : "source";
export const builtAt =
  typeof __STUDIO_TIME__ === "string" ? __STUDIO_TIME__ : "";
export type Builds = {
  runtime: string;
  builtAt: string;
  mcp?: string;
  preview?: string;
  plugin?: string;
};
