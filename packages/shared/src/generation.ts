import { z } from "zod/v3";

export const outputStyleSchema = z.enum(["wireframe", "visual"]);
export const stylePreferenceSchema = outputStyleSchema.or(z.literal("auto"));
export type StylePreference = z.infer<typeof stylePreferenceSchema>;
export type OutputStyle = z.infer<typeof outputStyleSchema>;
export const outputStyleLabels: Record<OutputStyle, string> = {
  wireframe: "纯原型",
  visual: "彩色 UI",
};
