import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { mkdir, readFile, writeFile, rename, rm } from "node:fs/promises";
import { dirname, join, posix } from "node:path";
import { randomUUID } from "node:crypto";
import { parseDocument } from "yaml";
import type {
  SkillInfo,
  SkillJob,
  SkillLibraryState,
  SkillSourceInput,
  SkillUpload,
} from "../../shared/src/skills.js";
import { parseProfile } from "./quality.js";
import { SkillRegistry, parseSkillHints } from "./skill-registry.js";
import type { SkillStage } from "../../shared/src/skills.js";
import { unpackSkillUpload } from "./skill-import.js";
import {
  digest,
  GithubRemote,
  normalizeSource,
  safeRepoPath,
  type RepositoryTree,
  type SkillRemote,
} from "./skill-github.js";

type Entry = Omit<SkillInfo, "cached">;
type SkillIndex = {
  entries: Entry[];
  repositories: RepositoryTree[];
  indexedAt: string;
  warnings: string[];
};
type Source = SkillSourceInput & {
  kind?: "github" | "local";
  fileName?: string;
  displayName?: string;
  id: string;
  enabled: boolean;
  index?: SkillIndex;
  error?: string;
};
export type SkillSession = {
  sources: { id: string; index?: SkillIndex }[];
  prepared?: Promise<void>;
  errors: string[];
};
const DEFAULT_SOURCE: SkillSourceInput = {
  url: "https://github.com/ChinaCarlos/designer-skills",
  ref: "",
  subdir: "",
};
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
const within = (path: string, prefix: string) =>
  !prefix || path === prefix || path.startsWith(prefix + "/");
async function pool<T, R>(
  items: T[],
  count: number,
  work: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  // Settle every worker before returning an error so staging cleanup is safe.
  const workers = await Promise.allSettled(
    Array.from({ length: Math.min(count, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        results[i] = await work(items[i]);
      }
    }),
  );
  const failed = workers.find((r) => r.status === "rejected");
  if (failed?.status === "rejected") throw failed.reason;
  return results;
}
export function skillMetadata(bytes: Buffer) {
  const match = /^\uFEFF?---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(
    bytes.toString("utf8"),
  );
  if (!match) throw new Error("SKILL.md 缺少 YAML 元信息");
  const document = parseDocument(match[1]);
  if (document.errors.length)
    throw new Error("SKILL.md 的 YAML 元信息无法解析");
  const data = document.toJS({ maxAliasCount: 10 });
  if (
    typeof data?.name !== "string" ||
    !data.name.trim() ||
    data.name.length > 200 ||
    typeof data?.description !== "string" ||
    !data.description.trim() ||
    data.description.length > 10000
  )
    throw new Error("SKILL.md 必须包含有效的 name 和 description");
  const hints = parseSkillHints(data.metadata);
  return {
    name: data.name.trim(),
    description: data.description.trim(),
    ...(hints ? { hints } : {}),
  };
}
export class SkillLibrary {
  private sources: Source[];
  private jobs = new Map<string, SkillJob>();
  private operations = new Map<string, Promise<void>>();
  private downloads = new Map<string, Promise<void>>();
  private cached = new Set<string>();
  private remote: SkillRemote;
  private importing = false;
  onChange: () => void = () => {};
  constructor(
    private directory: string,
    remote?: SkillRemote,
    defaults: SkillSourceInput[] = [DEFAULT_SOURCE],
  ) {
    this.remote = remote ?? new GithubRemote(join(directory, "git"));
    const file = join(directory, "sources.json");
    if (existsSync(file)) {
      const data = JSON.parse(readFileSync(file, "utf8"));
      if (data.version !== 1 || !Array.isArray(data.sources))
        throw new Error("Skills 配置版本无效。");
      this.sources = data.sources;
    } else {
      this.sources = defaults.map((source) => ({
        ...source,
        id: randomUUID(),
        enabled: true,
      }));
      this.save();
    }
    for (const source of this.sources)
      for (const entry of source.index?.entries ?? [])
        if (existsSync(join(this.cachePath(entry), ".complete.json")))
          this.cached.add(entry.id);
  }
  private save() {
    mkdirSync(this.directory, { recursive: true, mode: 0o700 });
    const path = join(this.directory, "sources.json");
    writeFileSync(
      path + ".tmp",
      // Keep older runtimes from re-adding a removed source on downgrade.
      JSON.stringify({ version: 1, defaultsVersion: 1, sources: this.sources }),
      { mode: 0o600 },
    );
    renameSync(path + ".tmp", path);
    this.onChange();
  }
  view(): SkillLibraryState {
    const sources = this.sources.map((source) => ({
      id: source.id,
      kind: source.kind ?? "github",
      fileName: source.fileName,
      displayName: source.displayName,
      url: source.url,
      ref: source.ref,
      subdir: source.subdir,
      enabled: source.enabled,
      indexedAt: source.index?.indexedAt,
      skillCount: source.index?.entries.length ?? 0,
      cachedCount:
        source.index?.entries.filter((e) => this.isCached(e)).length ?? 0,
      repositories:
        source.index?.repositories.map((r) => ({
          url: r.url,
          revision: r.revision,
        })) ?? [],
      warnings: source.index?.warnings ?? [],
      error: source.error,
      job: this.jobs.get(source.id),
    }));
    const entries = [
      ...new Map(
        this.sources
          .filter((s) => s.enabled)
          .flatMap((s) => s.index?.entries ?? [])
          .map((e) => [e.id, e]),
      ).values(),
    ];
    return {
      sources,
      total: entries.length,
      cached: entries.filter((e) => this.isCached(e)).length,
    };
  }
  catalog(sourceId: string): SkillInfo[] {
    return (this.source(sourceId).index?.entries ?? []).map((e) => ({
      ...e,
      cached: this.isCached(e),
    }));
  }
  private source(id: string) {
    const source = this.sources.find((s) => s.id === id);
    if (!source) throw new Error("技能来源不存在。");
    return source;
  }
  add(input: SkillSourceInput) {
    const normalized = normalizeSource(input);
    if (
      this.sources.some(
        (s) =>
          s.url.toLowerCase() === normalized.url.toLowerCase() &&
          s.ref === normalized.ref &&
          s.subdir === normalized.subdir,
      )
    )
      throw new Error("该仓库、分支和子目录已经添加。");
    if (this.sources.length >= 20) throw new Error("最多添加 20 个技能来源。");
    const source = { ...normalized, id: randomUUID(), enabled: true };
    this.sources.push(source);
    this.save();
    return source.id;
  }
  enable(id: string, enabled: boolean) {
    this.source(id).enabled = enabled;
    this.save();
  }
  async importFile(input: SkillUpload) {
    if (this.importing) throw new Error("正在导入技能，请稍后重试。");
    this.importing = true;
    const id = randomUUID();
    const target = join(this.directory, "imports", id);
    const staging = target + ".tmp";
    let published = false;
    try {
      if (this.sources.length >= 20)
        throw new Error("最多添加 20 个技能来源。");
      const upload = await unpackSkillUpload(input);
      if (
        this.sources.some(
          (s) =>
            s.kind === "local" &&
            s.index?.repositories[0]?.revision === upload.revision,
        )
      )
        throw new Error("该技能包已经导入，无需重复上传。");
      const url = `local:${id}`;
      const entries = upload.skillPaths.map((path) => ({
        ...skillMetadata(upload.files.get(path)!),
        id: digest(`${url}@${upload.revision}:${path}`),
        sourceId: id,
        repository: url,
        revision: upload.revision,
        path,
      }));
      await mkdir(staging, { recursive: true, mode: 0o700 });
      for (const [path, bytes] of upload.files) {
        const destination = join(staging, "repo", path);
        await mkdir(dirname(destination), { recursive: true });
        await writeFile(destination, bytes, { mode: 0o600 });
      }
      await writeFile(
        join(staging, ".complete.json"),
        JSON.stringify({ revision: upload.revision }),
        { mode: 0o600 },
      );
      await rename(staging, target);
      // Recheck after async file work: another request may have added a source.
      if (this.sources.length >= 20)
        throw new Error("最多添加 20 个技能来源。");
      const source: Source = {
        id,
        kind: "local",
        fileName: upload.fileName,
        displayName: entries.length === 1 ? entries[0].name : upload.fileName,
        url,
        ref: "",
        subdir: "",
        enabled: true,
        index: {
          entries,
          repositories: [
            { url, revision: upload.revision, files: [...upload.files.keys()] },
          ],
          indexedAt: new Date().toISOString(),
          warnings: [],
        },
      };
      this.sources.push(source);
      try {
        this.save();
      } catch (error) {
        this.sources = this.sources.filter((s) => s.id !== id);
        throw error;
      }
      published = true;
      return id;
    } finally {
      this.importing = false;
      await rm(staging, { recursive: true, force: true });
      if (!published) await rm(target, { recursive: true, force: true });
    }
  }
  remove(id: string, activeSessions: SkillSession[] = []) {
    const source = this.source(id);
    if (this.operations.has(id))
      throw new Error("请等待当前索引或下载完成后再移除。");
    if (source.kind === "local") {
      if (activeSessions.some((s) => s.sources.some((item) => item.id === id)))
        throw new Error("运行中的任务正在使用此技能包，请任务结束后再卸载。");
      const original = join(this.directory, "imports", source.id);
      const retired = original + ".removing";
      const exists = existsSync(original);
      if (exists) renameSync(original, retired);
      const previous = this.sources;
      this.sources = previous.filter((s) => s.id !== id);
      try {
        this.save();
      } catch (error) {
        this.sources = previous;
        if (exists) renameSync(retired, original);
        throw error;
      }
      for (const entry of source.index?.entries ?? [])
        this.cached.delete(entry.id);
      rmSync(retired, { recursive: true, force: true });
      return;
    }
    this.sources = this.sources.filter((s) => s.id !== id);
    this.save(); // Immutable cache remains available to running tasks.
  }
  private progress(
    id: string,
    action: SkillJob["action"],
    message: string,
    completed = 0,
    total = 0,
  ) {
    this.jobs.set(id, { action, message, completed, total });
    this.onChange();
  }
  async refresh(id: string): Promise<void> {
    if (this.source(id).kind === "local")
      throw new Error("本地技能包无需联网更新，请卸载后重新上传新版。");
    const pending = this.operations.get(id);
    if (pending) return pending;
    return this.operate(id, "index", async (source) => {
      source.index = await this.buildIndex(source);
    });
  }
  download(id: string, skillId?: string): Promise<void> {
    if (this.source(id).kind === "local")
      return Promise.reject(new Error("本地技能包已保存，无需下载。"));
    if (this.operations.has(id))
      return Promise.reject(new Error("该来源正在处理，请稍后重试。"));
    return this.operate(id, "download", async (source) => {
      if (!source.index) {
        source.index = await this.buildIndex(source);
        this.save();
      }
      const entries = skillId
        ? source.index.entries.filter((e) => e.id === skillId)
        : source.index.entries;
      if (!entries.length) throw new Error("没有可下载的技能，请先更新索引。");
      let completed = 0;
      this.progress(
        id,
        "download",
        "正在下载技能及配套文件",
        completed,
        entries.length,
      );
      await pool(entries, 3, async (entry) => {
        await this.cache(entry, source.index!);
        this.progress(
          id,
          "download",
          `已缓存 ${entry.name}`,
          ++completed,
          entries.length,
        );
      });
    });
  }
  private operate(
    id: string,
    action: SkillJob["action"],
    work: (source: Source) => Promise<void>,
  ) {
    const source = this.source(id);
    source.error = undefined;
    this.progress(
      id,
      action,
      action === "index" ? "正在读取 GitHub 目录" : "正在准备下载",
    );
    const promise = Promise.resolve()
      .then(() => work(source))
      .catch((error) => {
        source.error = message(error);
        throw error;
      })
      .finally(() => {
        this.operations.delete(id);
        this.jobs.delete(id);
        this.save();
      });
    this.operations.set(id, promise);
    return promise;
  }
  private async buildIndex(source: Source): Promise<SkillIndex> {
    const root = await this.remote.tree(source);
    const manifestPath = [source.subdir, ".claude-plugin/marketplace.json"]
      .filter(Boolean)
      .join("/");
    const selections: { tree: RepositoryTree; prefixes: string[] }[] = [
      { tree: root, prefixes: [source.subdir] },
    ];
    if (root.files.includes(manifestPath)) {
      const manifest = JSON.parse(
        (await this.remote.file(root, manifestPath, 1024 * 1024)).toString(),
      );
      if (!Array.isArray(manifest.plugins) || manifest.plugins.length > 100)
        throw new Error("技能市场目录格式无效或超过 100 个插件。");
      selections[0].prefixes = [];
      const external = new Map<
        string,
        { source: SkillSourceInput; prefixes: string[] }
      >();
      for (const plugin of manifest.plugins) {
        const location = plugin.source;
        if (
          typeof location === "string" &&
          (location.startsWith("./") || location === ".")
        ) {
          const relative =
            location === "." ? "" : safeRepoPath(location.slice(2), true);
          selections[0].prefixes.push(
            [source.subdir, relative].filter(Boolean).join("/"),
          );
        } else if (
          location &&
          typeof location === "object" &&
          ["git-subdir", "url", "github"].includes(location.source)
        ) {
          const input = normalizeSource({
            url: location.url ?? `https://github.com/${location.repo}`,
            ref: location.ref ?? "",
            subdir: "",
          });
          const key = `${input.url.toLowerCase()}@${input.ref}`;
          const group = external.get(key) ?? { source: input, prefixes: [] };
          group.prefixes.push(safeRepoPath(location.path ?? "", true));
          external.set(key, group);
        } else
          throw new Error(
            `暂不支持此市场来源格式：${String(plugin.name).slice(0, 100)}`,
          );
      }
      if (external.size > 10)
        throw new Error("单个技能市场最多关联 10 个外部仓库。");
      for (const group of external.values())
        selections.push({
          tree: await this.remote.tree(group.source),
          prefixes: group.prefixes,
        });
    }
    const candidates = selections.flatMap(({ tree, prefixes }) =>
      tree.files
        .filter(
          (p) =>
            (p === "SKILL.md" || p.endsWith("/SKILL.md")) &&
            prefixes.some((prefix) => within(p, prefix)),
        )
        .map((path) => ({ tree, path })),
    );
    const unique = [
      ...new Map(
        candidates.map((c) => [
          `${c.tree.url.toLowerCase()}@${c.tree.revision}:${c.path}`,
          c,
        ]),
      ).values(),
    ];
    if (!unique.length)
      throw new Error("没有发现 SKILL.md，请检查仓库、分支或子目录。");
    if (unique.length > 5000)
      throw new Error("单个来源最多索引 5000 个技能，请指定子目录。");
    let completed = 0;
    const warnings: string[] = [];
    this.progress(
      source.id,
      "index",
      "正在读取技能名称与用途",
      0,
      unique.length,
    );
    const entries = await pool(
      unique,
      8,
      async ({ tree, path }): Promise<Entry | undefined> => {
        // Frontmatter is obtained online; bodies are not persisted by indexing.
        const bytes = await this.remote.file(tree, path, 512 * 1024);
        let metadata;
        try {
          metadata = skillMetadata(bytes);
        } catch (error) {
          warnings.push(`${tree.url}: ${path}：${message(error)}`);
        }
        this.progress(
          source.id,
          "index",
          "正在读取技能名称与用途",
          ++completed,
          unique.length,
        );
        return metadata
          ? {
              ...metadata,
              id: digest(`${tree.url.toLowerCase()}@${tree.revision}:${path}`),
              sourceId: source.id,
              repository: tree.url,
              revision: tree.revision,
              path,
            }
          : undefined;
      },
    );
    const valid = entries
      .filter((e): e is Entry => Boolean(e))
      .sort((a, b) => a.name.localeCompare(b.name));
    if (!valid.length)
      throw new Error("发现的 SKILL.md 均缺少有效名称或描述。");
    return {
      entries: valid,
      repositories: selections.map((s) => s.tree),
      indexedAt: new Date().toISOString(),
      warnings,
    };
  }
  private cachePath(entry: Entry) {
    if (/^local:[a-f0-9-]{36}$/.test(entry.repository))
      return join(this.directory, "imports", entry.repository.slice(6));
    return join(this.directory, "cache", entry.id);
  }
  private isCached(entry: Entry) {
    if (
      !this.cached.has(entry.id) &&
      existsSync(join(this.cachePath(entry), ".complete.json"))
    )
      this.cached.add(entry.id);
    return this.cached.has(entry.id);
  }
  private treeFor(entry: Entry, index: SkillIndex) {
    const tree = index.repositories.find(
      (r) => r.url === entry.repository && r.revision === entry.revision,
    );
    if (!tree) throw new Error("技能版本的仓库目录缺失，请重新建立索引。");
    return tree;
  }
  private skillFiles(entry: Entry, tree: RepositoryTree) {
    const folder = posix.dirname(entry.path);
    return tree.files.filter(
      (p) =>
        within(p, folder === "." ? "" : folder) ||
        /^(LICENSE|LICENCE|NOTICE|COPYING)(\.[^/]*)?$/i.test(p),
    );
  }
  private async cache(entry: Entry, index: SkillIndex): Promise<void> {
    if (this.isCached(entry)) return;
    if (entry.repository.startsWith("local:"))
      throw new Error("本地技能文件缺失，请卸载后重新上传。");
    const pending = this.downloads.get(entry.id);
    if (pending) return pending;
    const task = (async () => {
      const tree = this.treeFor(entry, index);
      const files = this.skillFiles(entry, tree);
      if (files.length > 1000)
        throw new Error("技能目录超过 1000 个文件，请使用独立的技能目录。");
      const target = this.cachePath(entry),
        staging = `${target}.${randomUUID()}.tmp`;
      let bytes = 0;
      try {
        await mkdir(staging, { recursive: true, mode: 0o700 });
        await pool(files, 5, async (path) => {
          const content = await this.remote.file(tree, path);
          bytes += content.length;
          if (bytes > 25 * 1024 * 1024)
            throw new Error("单个技能超过 25 MB 缓存限制。");
          const destination = join(staging, "repo", safeRepoPath(path));
          await mkdir(dirname(destination), { recursive: true });
          await writeFile(destination, content, { mode: 0o600 });
        });
        await writeFile(
          join(staging, ".complete.json"),
          JSON.stringify({ revision: entry.revision, path: entry.path, files }),
        );
        await rename(staging, target);
        this.cached.add(entry.id);
        this.onChange();
      } finally {
        await rm(staging, { recursive: true, force: true });
      }
    })().finally(() => this.downloads.delete(entry.id));
    this.downloads.set(entry.id, task);
    return task;
  }
  session(): SkillSession {
    return {
      sources: this.sources
        .filter((s) => s.enabled)
        .map((s) => ({ id: s.id, index: s.index })),
      errors: [],
    };
  }
  private async prepare(session: SkillSession) {
    session.prepared ??= (async () => {
      for (const item of session.sources)
        if (!item.index) {
          try {
            await this.refresh(item.id);
            item.index = this.source(item.id).index;
            this.registries.delete(session);
          } catch (error) {
            session.errors.push(message(error));
          }
        }
    })();
    await session.prepared;
  }
  // Index objects are immutable. Active turns keep their pinned versions while a
  // refresh, uninstall or new import changes the set used by subsequent turns.
  private latest?: { indexes: SkillIndex[]; registry: SkillRegistry };
  private registries = new WeakMap<SkillSession, SkillRegistry>();
  registry(session: SkillSession) {
    const existing = this.registries.get(session);
    if (existing) return existing;
    const indexes = session.sources.flatMap((s) => (s.index ? [s.index] : []));
    if (
      !this.latest ||
      indexes.length !== this.latest.indexes.length ||
      indexes.some((index, i) => index !== this.latest!.indexes[i])
    ) {
      this.latest = {
        indexes,
        registry: new SkillRegistry(indexes.flatMap((i) => i.entries)),
      };
    }
    this.registries.set(session, this.latest.registry);
    return this.latest.registry;
  }
  async search(
    session: SkillSession,
    query = "",
    offset = 0,
    limit = 20,
    stage?: SkillStage,
    offline = false,
  ) {
    if (!offline) await this.prepare(session);
    const registry = this.registry(session);
    const ranked = await registry.rank(query, stage);
    return {
      total: ranked.length,
      offset,
      nextOffset: offset + limit < ranked.length ? offset + limit : null,
      skills: ranked
        .slice(offset, offset + limit)
        .map(({ entry, ...match }) => ({
          ...entry,
          ...match,
          cached: this.isCached(entry),
        })),
      errors: session.errors,
    };
  }
  async read(session: SkillSession, id: string, requestedPath?: string) {
    await this.prepare(session);
    const index = session.sources
      .map((s) => s.index)
      .find((i) => i?.entries.some((e) => e.id === id));
    const entry = index?.entries.find((e) => e.id === id);
    if (!index || !entry)
      throw new Error(
        "技能不在本次任务的索引中，请先搜索技能并使用返回的 ID。",
      );
    const path = requestedPath ? safeRepoPath(requestedPath) : entry.path;
    const tree = this.treeFor(entry, index);
    if (!tree.files.includes(path))
      throw new Error("该参考文件不在技能所属仓库版本中。");
    const cacheHit = this.isCached(entry);
    await this.cache(entry, index);
    const localPath = join(this.cachePath(entry), "repo", path);
    let content: Buffer;
    try {
      content = await readFile(localPath);
    } catch (error: any) {
      if (error.code !== "ENOENT") throw error;
      if (entry.repository.startsWith("local:"))
        throw new Error("本地技能文件缺失，请卸载后重新上传。");
      content = await this.remote.file(tree, path);
      await mkdir(dirname(localPath), { recursive: true });
      const temporary = `${localPath}.${randomUUID()}.tmp`;
      await writeFile(temporary, content, { mode: 0o600 });
      await rename(temporary, localPath);
    }
    const profilePath = posix.join(
      posix.dirname(entry.path),
      "rules/studio.json",
    );
    const hasProfile = path === entry.path && tree.files.includes(profilePath);
    const profile = hasProfile
      ? parseProfile(
          await readFile(
            join(this.cachePath(entry), "repo", profilePath),
            "utf8",
          ).catch(() => undefined),
        )
      : undefined;
    const binary =
      content.subarray(0, 8192).includes(0) ||
      /\.(png|jpe?g|webp|gif|pdf|zip|woff2?|ttf)$/i.test(path);
    const largeText = !binary && content.length > 512 * 1024;
    return {
      id: entry.id,
      name: entry.name,
      repository: entry.repository,
      revision: entry.revision,
      path,
      ...(hasProfile
        ? profile
          ? { profile }
          : { profileError: "Invalid or unavailable rules/studio.json" }
        : {}),
      localPath,
      cacheHit,
      binary,
      content: binary || largeText ? undefined : content.toString("utf8"),
      note: largeText
        ? "This text file exceeds 512 KB. Read only the necessary sections from localPath."
        : undefined,
      files: this.skillFiles(entry, tree),
    };
  }
}
