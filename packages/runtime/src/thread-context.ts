import { createHash } from "node:crypto";
import type { ModelSelection } from "../../shared/src/models.js";

export async function resumeDesignThread(
  agent: { call: (method: string, params: any) => Promise<any> },
  session: { threadId?: string; instructionHash?: string },
  cwd: string,
  developerInstructions: string,
  selection?: ModelSelection,
) {
  const hash = createHash("sha256").update(developerInstructions).digest("hex");
  const config = {
    cwd,
    sandbox: "workspace-write",
    approvalPolicy: "on-request",
    ...(selection?.model ? { model: selection.model } : {}),
    ...(selection?.effort
      ? { config: { model_reasoning_effort: selection.effort } }
      : {}),
  };
  const response = session.threadId
    ? await agent.call("thread/resume", {
        ...config,
        threadId: session.threadId,
      })
    : await agent.call("thread/start", { ...config, developerInstructions });
  // Codex 0.155.1 can retain old instructions on resume. Append an explicit
  // developer update only when the rules / selected skill resources change.
  // An unchanged follow-up relies on the thread's preserved context.
  if (session.threadId && session.instructionHash !== hash)
    await agent.call("thread/inject_items", {
      threadId: response.thread.id,
      items: [
        {
          type: "message",
          role: "developer",
          content: [{ type: "input_text", text: developerInstructions }],
        },
      ],
    });
  return { threadId: response.thread.id as string, instructionHash: hash };
}
