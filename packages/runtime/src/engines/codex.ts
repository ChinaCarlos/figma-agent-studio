import { CodexAgent, normalizeEvent } from "../agent.js";
import { readModelCatalog } from "../models.js";
import { resolveModelSelection } from "../../../shared/src/models.js";
import { resumeDesignThread } from "../thread-context.js";
import { approvalResponse, isMcpToolApproval } from "../approvals.js";
import { turnInput } from "../attachments.js";
import type {
  AgentEngine,
  EngineContext,
  EngineTurn,
  ProbeContext,
} from "./types.js";

export async function codexModels(context: ProbeContext) {
  const agent = new CodexAgent({
    ...context,
    cwd: context.root,
    token: "",
    maintenance: true,
    requestTimeoutMs: 20000,
  });
  try {
    await agent.start();
    return await readModelCatalog(agent, context.root);
  } finally {
    await agent.stop();
  }
}
export class CodexEngine implements AgentEngine {
  private agent: CodexAgent;
  private turnId?: string;
  private cancelled = false;
  constructor(private context: EngineContext) {
    this.agent = new CodexAgent({ ...context, mode: context.run.mode });
  }
  async run(turn: EngineTurn) {
    const { agent, context: c } = this;
    let resolveDone!: () => void, rejectDone!: (error: Error) => void;
    const done = new Promise<void>((resolve, reject) => {
      resolveDone = resolve;
      rejectDone = reject;
    });
    void done.catch(() => {});
    agent.onExit = rejectDone;
    agent.onEvent = (method, params) => {
      if (this.cancelled) return;
      if (method === "turn/started") this.turnId = params.turn?.id;
      if (method === "turn/completed") {
        params.turn?.status === "completed"
          ? resolveDone()
          : rejectDone(
              Error(params.turn?.error?.message || "Task interrupted"),
            );
        return;
      }
      const e = normalizeEvent(method, params);
      if (e) c.emit(e.kind, e.data);
    };
    agent.onRequest = (id, method, params) => {
      if (
        ![
          "item/commandExecution/requestApproval",
          "item/fileChange/requestApproval",
          "item/tool/requestUserInput",
        ].includes(method) &&
        !isMcpToolApproval(method, params)
      ) {
        agent.reject(id, "Unsupported request");
        return;
      }
      void c
        .approve(method, params)
        .then((answer) => {
          if (!this.cancelled)
            agent.respond(id, approvalResponse({ method, params }, answer));
        })
        .catch(() => {});
    };
    await agent.start();
    if (this.cancelled) return;
    const model = resolveModelSelection(
      await readModelCatalog(agent, c.cwd),
      turn.selection,
    );
    c.configured(model);
    const thread = await resumeDesignThread(
      agent,
      c.session,
      c.cwd,
      turn.instructions,
      model,
    );
    if (this.cancelled) return;
    c.remember(thread.threadId, thread.instructionHash);
    const result = await agent.call("turn/start", {
      ...model,
      threadId: thread.threadId,
      input: turnInput(turn.text, c.local, c.session.id, c.run),
      summary: "auto",
    });
    this.turnId = result.turn.id;
    await done;
  }
  async stop() {
    this.cancelled = true;
    if (this.turnId && this.context.session.threadId)
      void this.agent
        .call("turn/interrupt", {
          threadId: this.context.session.threadId,
          turnId: this.turnId,
        })
        .catch(() => {});
    await this.agent.stop();
  }
}
