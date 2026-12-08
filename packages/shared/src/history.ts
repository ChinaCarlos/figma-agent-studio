import { z } from "zod/v3";
const ids = z
  .array(z.string().min(1))
  .min(1)
  .max(500)
  .transform((value) => [...new Set(value)]);
const name = z
  .string()
  .trim()
  .min(1, "请输入分组名称。")
  .max(40, "分组名称最多 40 个字符。");
export const historyCommandSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("createGroup"), name }),
  z.object({
    action: z.literal("renameGroup"),
    groupId: z.string().min(1),
    name,
  }),
  z.object({ action: z.literal("dissolveGroup"), groupId: z.string().min(1) }),
  z.object({
    action: z.literal("moveSessions"),
    ids,
    groupId: z.string().min(1).nullable(),
  }),
  z.object({
    action: z.literal("deleteSessions"),
    ids,
    confirmed: z.literal(true),
  }),
  z.object({ action: z.literal("restoreSessions"), ids }),
]);
export type HistoryCommand = z.infer<typeof historyCommandSchema>;
