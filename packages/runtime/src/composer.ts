import { existsSync, readFileSync, writeFileSync, renameSync } from "node:fs";
import { z } from "zod/v3";
import { selectionReferencesSchema } from "../../shared/src/selection-context.js";
import { uploadsSchema, decodeUploads } from "./attachments.js";

export const composerSchema = z.object({
  sessionId: z.string().max(100).nullable().default(null),
  prompt: z.string().max(12000).default(""),
  references: selectionReferencesSchema,
  attachments: uploadsSchema,
});
export type ComposerDraft = z.infer<typeof composerSchema>;
export type SavedComposer = ComposerDraft & { revision: number };
export class ComposerStore {
  private entries: Record<string, SavedComposer>;
  constructor(private file: string) {
    this.entries = existsSync(file)
      ? JSON.parse(readFileSync(file, "utf8"))
      : {};
  }
  key(fileKey: string, pageId: string) {
    return JSON.stringify([fileKey, pageId]);
  }
  read(key: string): SavedComposer {
    return structuredClone(
      this.entries[key] ?? { ...composerSchema.parse({}), revision: 0 },
    );
  }
  write(key: string, revision: number, input: unknown) {
    if (this.read(key).revision !== revision)
      throw Error(
        "草稿已在另一窗口更新，请先复制当前输入，再重新打开插件后重试。",
      );
    const draft = composerSchema.parse(input);
    decodeUploads(draft.attachments);
    const next = { ...draft, revision: revision + 1 };
    this.entries[key] = next;
    this.persist();
    return structuredClone(next);
  }
  removeSession(id: string) {
    let changed = false;
    for (const [key, draft] of Object.entries(this.entries))
      if (draft.sessionId === id) {
        this.entries[key] = {
          ...composerSchema.parse({}),
          revision: draft.revision + 1,
        };
        changed = true;
      }
    if (changed) this.persist();
  }
  private persist() {
    writeFileSync(this.file + ".tmp", JSON.stringify(this.entries), {
      mode: 0o600,
    });
    renameSync(this.file + ".tmp", this.file);
  }
}
