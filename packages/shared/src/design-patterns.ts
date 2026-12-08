import { z } from "zod/v3";
export const PRO_MAX_SOURCE = {
  url: "https://github.com/nextlevelbuilder/ui-ux-pro-max-skill",
  ref: "",
  subdir: ".claude/skills/ui-ux-pro-max",
};
export const patternSearchSchema = z.object({
  id: z.string().regex(/^[a-f0-9]{64}$/),
  query: z.string().trim().min(2).max(200),
  domain: z
    .enum([
      "design-system",
      "product",
      "style",
      "color",
      "typography",
      "icons",
      "ux",
    ])
    .default("design-system"),
});
