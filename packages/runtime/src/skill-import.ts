import JSZip from "jszip";
import { createHash } from "node:crypto";
import type { Readable } from "node:stream";
import {
  MAX_SKILL_UPLOAD_BYTES,
  skillUploadSchema,
  type SkillUpload,
} from "../../shared/src/skills.js";
import { safeRepoPath } from "./skill-github.js";

const MAX_FILES = 1000;
const MAX_EXPANDED_BYTES = 25 * 1024 * 1024;
const MAX_FILE_BYTES = 5 * 1024 * 1024;

// Check the original name, before JSZip's traversal normalization. Imported
// files are data only; symlinks and executable filesystem permissions are not kept.
function importPath(value: string) {
  if (value.length > 400 || value.includes(":"))
    throw new Error("技能包包含不支持的文件路径。");
  return safeRepoPath(value).normalize("NFC");
}

export async function unpackSkillUpload(input: SkillUpload) {
  const { name, data } = skillUploadSchema.parse(input);
  if (
    /[\\/\x00-\x1f\x7f]/.test(name) ||
    (name !== "SKILL.md" && !/\.zip$/i.test(name))
  )
    throw new Error("请选择 SKILL.md 或 ZIP 技能包。");
  if (data.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(data))
    throw new Error("上传文件编码无效。");
  const bytes = Buffer.from(data, "base64");
  if (bytes.toString("base64") !== data) throw new Error("上传文件编码无效。");
  if (!bytes.length || bytes.length > MAX_SKILL_UPLOAD_BYTES)
    throw new Error("技能文件不能为空，上传大小最多 10 MB。");
  const files = new Map<string, Buffer>();
  if (name === "SKILL.md") {
    files.set("SKILL.md", bytes);
  } else {
    let zip: JSZip;
    try {
      zip = await JSZip.loadAsync(bytes, { createFolders: false });
    } catch {
      throw new Error("无法读取 ZIP，请检查文件是否损坏或加密。");
    }
    const entries = Object.values(zip.files);
    if (entries.length > MAX_FILES)
      throw new Error("技能包最多包含 1000 个文件和目录。");
    const paths = new Set<string>();
    let total = 0;
    for (const entry of entries) {
      const original =
        (entry as typeof entry & { unsafeOriginalName?: string })
          .unsafeOriginalName ?? entry.name;
      const path = importPath(original.replace(/\/$/, ""));
      const mode =
        typeof entry.unixPermissions === "string"
          ? parseInt(entry.unixPermissions, 8)
          : (entry.unixPermissions ?? 0);
      const type = mode & 0xf000;
      if (type && type !== (entry.dir ? 0x4000 : 0x8000))
        throw new Error("技能包不支持符号链接或特殊文件。");
      if (
        entry.dir ||
        path.startsWith("__MACOSX/") ||
        path.split("/").at(-1) === ".DS_Store"
      )
        continue;
      const key = path.toLowerCase();
      if (paths.has(key))
        throw new Error("技能包包含重名路径，请统一文件名大小写。");
      paths.add(key);
      // Bound inflation while streaming, rather than after allocating the full
      // decompressed file. Central-directory size claims are not trusted.
      const content = await new Promise<Buffer>((resolve, reject) => {
        const chunks: Buffer[] = [];
        let size = 0;
        const stream = entry.nodeStream("nodebuffer") as Readable;
        stream.on("data", (chunk: Buffer) => {
          size += chunk.length;
          total += chunk.length;
          if (size > MAX_FILE_BYTES || total > MAX_EXPANDED_BYTES) {
            reject(
              new Error("解压后单个文件最多 5 MB，技能包合计最多 25 MB。"),
            );
            stream.destroy();
          } else chunks.push(chunk);
        });
        stream.on("error", () =>
          reject(new Error("无法读取 ZIP，请检查文件是否损坏或加密。")),
        );
        stream.on("end", () => resolve(Buffer.concat(chunks)));
      });
      files.set(path, content);
    }
    for (const path of files.keys()) {
      const parts = path.split("/");
      for (let i = 1; i < parts.length; i++)
        if (paths.has(parts.slice(0, i).join("/").toLowerCase()))
          throw new Error("技能包的文件和目录路径冲突。");
    }
  }
  const skillPaths = [...files.keys()].filter(
    (p) => p === "SKILL.md" || p.endsWith("/SKILL.md"),
  );
  if (!skillPaths.length)
    throw new Error("技能包中没有 SKILL.md，请按格式说明整理文件。");
  for (const path of skillPaths)
    if (files.get(path)!.length > 512 * 1024)
      throw new Error("单个 SKILL.md 最多 512 KB。");
  for (const path of skillPaths) {
    let text: string;
    try {
      text = new TextDecoder("utf-8", { fatal: true }).decode(files.get(path)!);
    } catch {
      throw new Error("SKILL.md 请使用 UTF-8 编码。");
    }
    if (!text.replace(/^\uFEFF?---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/, "").trim())
      throw new Error("SKILL.md 需要包含指令正文。");
  }
  const hash = createHash("sha256");
  for (const path of [...files.keys()].sort()) {
    const content = files.get(path)!;
    hash.update(JSON.stringify([path, content.length]));
    hash.update(content);
  }
  return { files, skillPaths, revision: hash.digest("hex"), fileName: name };
}
