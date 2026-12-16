import { previewTools } from "../../shared/src/preview.js";
import { MANAGED_NODE_EDIT_TOOLS } from "../../shared/src/design-edits.js";

export function isMcpToolApproval(method: string, params: any): boolean {
  return (
    method === "mcpServer/elicitation/request" &&
    params?.serverName === "figma_studio" &&
    params.mode === "form" &&
    params._meta?.codex_approval_kind === "mcp_tool_call" &&
    params.requestedSchema?.type === "object" &&
    Object.keys(params.requestedSchema.properties ?? {}).length === 0 &&
    (params.requestedSchema.required ?? []).length === 0
  );
}

export function approvalResponse(
  request: { method: string; params: any },
  input: { accept?: boolean; answers?: Record<string, unknown> },
) {
  if (isMcpToolApproval(request.method, request.params)) {
    // One call only. Never persist approval into the user's global config.
    return {
      action: input.accept === true ? "accept" : "decline",
      content: null,
      _meta: null,
    };
  }
  if (request.method === "item/tool/requestUserInput") {
    const answers: Record<string, { answers: string[] }> = {};
    for (const question of request.params.questions ?? [])
      answers[question.id] = {
        answers: [String(input.answers?.[question.id] ?? "")],
      };
    return { answers };
  }
  if (
    [
      "item/commandExecution/requestApproval",
      "item/fileChange/requestApproval",
    ].includes(request.method)
  )
    return { decision: input.accept === true ? "accept" : "decline" };
  throw new Error("暂不支持此交互请求，未授予权限。");
}

export function managedDesignToolConfig(
  mode: "design" | "plan" | undefined,
  token: string,
  preview = false,
) {
  if (mode !== "design" || !token) return "";
  // Only the task-local child server receives this config. The bridge enforces
  // the active designId and the plugin checks live node ownership before edits.
  const tools = [
    ...(preview ? previewTools : []),
    "apply_design",
    "refresh_annotations",
    ...MANAGED_NODE_EDIT_TOOLS,
  ];
  return `,tools={${tools.map((name) => `${name}={approval_mode="approve"}`).join(",")}}`;
}
