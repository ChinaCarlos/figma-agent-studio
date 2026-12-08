import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, access } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import type { SkillSourceInput } from "../../shared/src/skills.js";

const exec = promisify(execFile);
export const digest = (text: string) =>
  createHash("sha256").update(text).digest("hex");
export type RepositoryTree = { url: string; revision: string; files: string[] };
export interface SkillRemote {
  tree(source: SkillSourceInput): Promise<RepositoryTree>;
  file(tree: RepositoryTree, path: string, limit?: number): Promise<Buffer>;
}
export function safeRepoPath(value: string, allowEmpty = false) {
  if (allowEmpty && !value) return "";
  if (
    !value ||
    value.includes("\\") ||
    /[\x00-\x1f\x7f]/.test(value) ||
    value
      .split("/")
      .some((p) => !p || p === "." || p === ".." || p.toLowerCase() === ".git")
  )
    throw new Error("仓库路径不合法，请使用不含 .. 的相对路径。");
  return value;
}
export function normalizeSource(input: SkillSourceInput): SkillSourceInput {
  let url: URL;
  try {
    url = new URL(input.url);
  } catch {
    throw new Error("请输入完整的 GitHub 仓库地址。");
  }
  const parts = url.pathname
    .replace(/\/$/, "")
    .replace(/\.git$/, "")
    .split("/")
    .slice(1);
  if (
    url.protocol !== "https:" ||
    url.hostname !== "github.com" ||
    url.port ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    parts.length !== 2 ||
    parts.some((p) => !/^[A-Za-z0-9_.-]+$/.test(p) || p === "." || p === "..")
  )
    throw new Error(
      "请使用 https://github.com/作者/仓库；分支和子目录在下方单独填写。",
    );
  const ref = input.ref.trim();
  if (
    ref &&
    (!/^[A-Za-z0-9_][A-Za-z0-9_./-]*$/.test(ref) ||
      ref.includes("..") ||
      ref.includes("//") ||
      ref.endsWith("/"))
  )
    throw new Error("分支、标签或提交版本格式不正确。");
  return {
    url: `https://github.com/${parts.join("/")}`,
    ref,
    subdir: safeRepoPath(
      input.subdir.replace(/^\.\//, "").replace(/\/$/, ""),
      true,
    ),
  };
}
export class GithubRemote implements SkillRemote {
  private pending = new Map<string, Promise<RepositoryTree>>();
  constructor(private directory: string) {}
  tree(input: SkillSourceInput) {
    const source = normalizeSource(input);
    const key = digest(`${source.url.toLowerCase()}@${source.ref}`);
    const current = this.pending.get(key);
    if (current) return current;
    const job = this.fetchTree(source, key).finally(() =>
      this.pending.delete(key),
    );
    this.pending.set(key, job);
    return job;
  }
  private async fetchTree(
    source: SkillSourceInput,
    key: string,
  ): Promise<RepositoryTree> {
    const cwd = join(this.directory, key);
    await mkdir(cwd, { recursive: true, mode: 0o700 });
    const git = async (args: string[]) => {
      try {
        return (
          await exec(
            "git",
            [
              "-c",
              "core.hooksPath=/dev/null",
              "-c",
              "credential.helper=",
              "-c",
              "protocol.file.allow=never",
              "-c",
              "protocol.ext.allow=never",
              ...args,
            ],
            {
              cwd,
              timeout: 60000,
              maxBuffer: 16 * 1024 * 1024,
              env: {
                ...process.env,
                GIT_TERMINAL_PROMPT: "0",
                GIT_CONFIG_NOSYSTEM: "1",
                GIT_CONFIG_GLOBAL: "/dev/null",
              },
            },
          )
        ).stdout;
      } catch (error: any) {
        if (error.code === "ENOENT")
          throw new Error("建立在线索引需要 Git，请安装 Git 后重试。");
        throw new Error(
          "读取 GitHub 目录失败，请检查网络、公开仓库地址和分支。已保存的索引与缓存仍保留。",
        );
      }
    };
    try {
      await access(join(cwd, "HEAD"));
    } catch {
      await git(["init", "--bare"]);
    }
    await git([
      "fetch",
      "--no-tags",
      "--depth=1",
      "--filter=blob:none",
      source.url + ".git",
      source.ref || "HEAD",
    ]);
    const revision = (await git(["rev-parse", "FETCH_HEAD"])).trim();
    if (!/^[a-f0-9]{40,64}$/.test(revision))
      throw new Error("GitHub 返回了无效版本。");
    // No checkout, submodules, hooks, or repository scripts are executed.
    const listing = await git(["ls-tree", "-r", "-z", revision]);
    const files = listing
      .split("\0")
      .filter(Boolean)
      .flatMap((line) => {
        const match = /^(100644|100755) blob [a-f0-9]+\t([\s\S]+)$/.exec(line);
        if (!match) return []; // Exclude symlinks and submodules.
        return [safeRepoPath(match[2])];
      });
    if (files.length > 100000)
      throw new Error("仓库目录过大，请选择较小的 Skills 仓库。");
    return { url: source.url, revision, files };
  }
  async file(
    tree: RepositoryTree,
    path: string,
    limit = 5 * 1024 * 1024,
  ): Promise<Buffer> {
    safeRepoPath(path);
    if (!tree.files.includes(path))
      throw new Error("文件不在该版本的仓库目录中。");
    const repo = new URL(tree.url).pathname;
    const url = `https://raw.githubusercontent.com${repo}/${tree.revision}/${path.split("/").map(encodeURIComponent).join("/")}`;
    const response = await fetch(url, {
      signal: AbortSignal.timeout(30000),
      redirect: "error",
    });
    if (!response.ok)
      throw new Error(
        `读取 GitHub 文件失败（HTTP ${response.status}）：${path}`,
      );
    if (Number(response.headers.get("content-length") || 0) > limit)
      throw new Error(`文件超过大小限制：${path}`);
    const chunks: Uint8Array[] = [];
    let size = 0;
    for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
      size += chunk.length;
      if (size > limit) throw new Error(`文件超过大小限制：${path}`);
      chunks.push(chunk);
    }
    return Buffer.concat(chunks);
  }
}
