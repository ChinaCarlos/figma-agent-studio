import { z } from "zod/v3";

export const outputStyleSchema = z.enum(["wireframe", "visual"]);
export type OutputStyle = z.infer<typeof outputStyleSchema>;
export const outputStyleLabels: Record<OutputStyle, string> = {
  wireframe: "纯原型",
  visual: "彩色 UI",
};
export function savedOutputStyle(value: unknown): OutputStyle {
  return outputStyleSchema.safeParse(value).data ?? "visual";
}
