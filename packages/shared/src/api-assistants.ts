import { z } from "zod/v3";
import { customAssistantIdSchema } from "./engines.js";

export const apiAssistantConfigSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1)
      .refine((s) => Array.from(s).length <= 6, "助手名称不能超过 6 个字符。"),
    protocol: z.literal("openai-chat").default("openai-chat"),
    baseUrl: z
      .string()
      .trim()
      .url()
      .max(2000)
      .transform((value) => value.replace(/\/+$/, ""))
      .refine((value) => {
        const parts = /^(https?):\/\/([^/?#]+)(\/[^?#]*)?$/.exec(value);
        if (!parts || parts[2].includes("@")) return false;
        const [, protocol, authority, path = ""] = parts;
        return (
          (protocol === "https" ||
            /^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/.test(authority)) &&
          !/\/(chat\/completions|models|responses|messages)$/.test(path)
        );
      }, "请填写 HTTPS API 根地址；本机服务允许 HTTP。不要包含密钥、查询参数或具体接口路径。"),
    model: z.string().trim().min(1).max(200),
    timeoutSeconds: z.number().int().min(10).max(300).default(90),
    maxTokens: z.number().int().min(256).max(32768).default(8192),
    temperature: z.number().min(0).max(2).optional(),
    vision: z.boolean().default(false),
    thinking: z.enum(["default", "disabled"]).default("default"),
    systemPrompt: z.string().max(4000).default(""),
  })
  .strict();
export const apiAssistantDraftSchema = apiAssistantConfigSchema.extend({
  id: customAssistantIdSchema.optional(),
  apiKey: z.string().trim().max(4096).optional(),
});
export type ApiAssistantConfig = z.infer<typeof apiAssistantConfigSchema>;
export type ApiAssistantDraft = z.infer<typeof apiAssistantDraftSchema>;
export type ApiProbeResult = {
  checkedAt: string;
  chat: boolean;
  streaming: boolean;
  tools: boolean;
  latencyMs: number;
  error?: string;
};
export type ApiAssistant = ApiAssistantConfig & {
  id: `api-${string}`;
  hasKey: boolean;
  revision: number;
  test?: ApiProbeResult;
};
export const apiAssistantCommandSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("save"), draft: apiAssistantDraftSchema }),
  z.object({ action: z.literal("test"), draft: apiAssistantDraftSchema }),
  z.object({ action: z.literal("models"), draft: apiAssistantDraftSchema }),
  z.object({ action: z.literal("delete"), id: customAssistantIdSchema }),
]);
