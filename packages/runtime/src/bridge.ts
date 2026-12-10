import { randomUUID } from "node:crypto";
import type { Target } from "../../shared/src/index.js";
import {
  MANAGED_NODE_EDIT_TOOLS,
  type DesignEditScope,
} from "../../shared/src/design-edits.js";

type Peer = { target: Target; send: (message: unknown) => void };
type Pending = {
  peerId: string;
  runId?: string;
  resolve: (value: any) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
};
export class Bridge {
  peers = new Map<string, Peer>();
  pending = new Map<string, Pending>();
  add(target: Target, send: Peer["send"]) {
    const previous = this.peers.get(target.instanceId);
    if (previous && previous.send !== send) this.remove(target.instanceId);
    this.peers.set(target.instanceId, { target, send });
  }
  remove(peerId: string, expectedSend?: Peer["send"]) {
    if (expectedSend && this.peers.get(peerId)?.send !== expectedSend)
      return false;
    this.peers.delete(peerId);
    for (const [id, p] of this.pending)
      if (p.peerId === peerId) {
        clearTimeout(p.timer);
        p.reject(
          new Error(
            "Figma connection closed; read the canvas before retrying this operation.",
          ),
        );
        this.pending.delete(id);
      }
    return true;
  }
  list() {
    return [...this.peers.values()].map((p) => p.target);
  }
  select(fileKey?: string, instanceId?: string) {
    const matches = this.list().filter(
      (p) =>
        (!fileKey || p.fileKey === fileKey) &&
        (!instanceId || p.instanceId === instanceId),
    );
    if (matches.length !== 1)
      throw new Error(
        matches.length
          ? "Multiple Figma files are connected; specify fileKey."
          : "Open and connect Figma Agent Studio in the target file.",
      );
    return matches[0];
  }
  resolveSessionTarget(bound: Target) {
    const matches = this.list().filter(
      (target) =>
        target.fileKey === bound.fileKey && target.pageId === bound.pageId,
    );
    const original = matches.find(
      (target) => target.instanceId === bound.instanceId,
    );
    if (original) return original;
    if (matches.length === 1) return matches[0];
    if (matches.length > 1)
      throw new Error("该会话对应的页面有多个插件连接，请只保留一个后重试。");
    if (this.list().some((target) => target.fileKey === bound.fileKey))
      throw new Error(`请切回会话对应的 Figma 页面“${bound.pageName}”后重试。`);
    throw new Error(`请在 Figma 文件“${bound.fileName}”中运行插件后重试。`);
  }
  async request(
    target: Target,
    tool: string,
    nodeIds: string[] | undefined,
    params: any,
    runId?: string,
    editScope?: DesignEditScope,
  ) {
    const peer = this.peers.get(target.instanceId);
    if (
      !peer ||
      peer.target.pageId !== target.pageId ||
      peer.target.fileKey !== target.fileKey
    )
      throw new Error(
        "Target file or page changed. Reconnect to the original page before continuing.",
      );
    if (editScope) {
      if (
        !runId ||
        !editScope.designId ||
        !MANAGED_NODE_EDIT_TOOLS.has(tool) ||
        !nodeIds?.length
      )
        throw new Error(
          "Managed edits require a task, designId and explicit nodeIds from read_design.",
        );
      if (peer.target.scopedEditsVersion !== 1)
        throw new Error(
          "Reopen the updated Figma Agent Studio plugin to enable scoped automatic edits.",
        );
      if (
        editScope.referenceRootIds?.length &&
        peer.target.selectionContextVersion !== 1
      )
        throw Error(
          "Reopen the updated plugin to enable selection-scoped edits.",
        );
    }
    const requestId = randomUUID();
    return new Promise<any>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(requestId);
        reject(
          new Error(
            "Figma operation timed out. Inspect the canvas before retrying.",
          ),
        );
      }, 120000);
      this.pending.set(requestId, {
        peerId: target.instanceId,
        runId,
        resolve,
        reject,
        timer,
      });
      try {
        peer.send({
          type: "bridge.request",
          requestId,
          tool,
          nodeIds,
          params,
          runId,
          editScope,
          pageId: target.pageId,
        });
      } catch (error) {
        clearTimeout(timer);
        this.pending.delete(requestId);
        reject(error);
      }
    });
  }
  reply(peerId: string, message: any, expectedSend?: Peer["send"]) {
    if (expectedSend && this.peers.get(peerId)?.send !== expectedSend) return;
    const p = this.pending.get(message.requestId);
    if (!p || p.peerId !== peerId) return;
    clearTimeout(p.timer);
    this.pending.delete(message.requestId);
    message.ok
      ? p.resolve(message.data)
      : p.reject(new Error(message.error || "Figma operation failed"));
  }
  cancel(runId: string) {
    for (const peer of this.peers.values())
      peer.send({ type: "bridge.cancel", runId });
    for (const [id, p] of this.pending)
      if (p.runId === runId) {
        clearTimeout(p.timer);
        p.reject(
          new Error(
            "Task interrupted; already applied changes remain on canvas.",
          ),
        );
        this.pending.delete(id);
      }
  }
}
