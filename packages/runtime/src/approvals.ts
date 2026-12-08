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
) {
  if (mode !== "design" || !token) return "";
  // These endpoints are constrained by the runtime to the active task's target
  // and designId. Arbitrary node mutations and filesystem export stay reviewed.
  return ',tools={apply_design={approval_mode="approve"},refresh_annotations={approval_mode="approve"}}';
}
