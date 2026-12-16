import { DesignSystems } from "../design-system.js";
import { setInterval, setTimeout, clearInterval } from "node:timers";
import { createServer, type Server } from "node:http";
import { randomBytes, randomUUID } from "node:crypto";
import {
  readFileSync,
  mkdirSync,
  renameSync,
  writeFileSync,
  existsSync,
  rmSync,
} from "node:fs";
import { join } from "node:path";
import { WebSocketServer, type WebSocket } from "ws";
import {
  makeSpec,
  previewPatch,
  themeSchema,
  type Service,
  type Project,
  type PreviewSettings,
  type PreviewSpec,
} from "../../../shared/src/preview.js";
type RecordFile = {
  meta: Project;
  items: { version: number; spec: PreviewSpec }[];
};
type Instance = {
  key: string;
  service: Service;
  clients: Set<WebSocket>;
  spec: PreviewSpec;
};
export class PreviewManager {
  private server?: Server;
  private ws = new WebSocketServer({ noServer: true, maxPayload: 600000 });
  private active = new Map<string, Instance>();
  private projects = new Map<string, Project>();
  private timer?: ReturnType<typeof setInterval>;
  private port = 0;
  private queue: Promise<unknown> = Promise.resolve();
  private closing = false;
  constructor(
    private root: string,
    private prefs: () => PreviewSettings,
    private reserved: number[],
    private notify: () => void,
    private busy: (session: string) => boolean = () => false,
  ) {
    this.systems = new DesignSystems(root);
  }
  readonly systems: DesignSystems;
  exclusive<T>(task: () => Promise<T>): Promise<T> {
    const next = this.queue.then(task);
    this.queue = next.catch(() => {});
    return next;
  }
  private path(id: string) {
    if (!/^[a-zA-Z0-9_-]{1,90}$/.test(id)) throw Error("Invalid project");
    return join(this.root, ".local/previews/projects", id + ".json");
  }
  theme() {
    const file = join(this.root, ".local/previews/themes/op.json");
    if (existsSync(file))
      return themeSchema.parse(JSON.parse(readFileSync(file, "utf8")));
  }
  read(id: string): RecordFile {
    const path = this.path(id);
    if (!existsSync(path)) throw Error("Preview unavailable");
    return JSON.parse(readFileSync(path, "utf8"));
  }
  recover(id: string) {
    try {
      if (!existsSync(this.path(id))) return;
      const { meta, items } = this.read(id);
      this.projects.set(id, {
        ...meta,
        projectId: id,
        fromSelection: !!items.at(-1)?.spec.source,
      });
    } catch {
      /* One damaged preview must not block the host. */
    }
  }
  view() {
    return {
      projects: [...this.projects.values()],
      services: [...this.active.values()].map((i) => ({ ...i.service })),
    };
  }
  current(id: string) {
    return this.projects.get(id);
  }
  get(id: string, version?: number) {
    const items = this.read(id).items;
    const spec =
      version === undefined
        ? items.at(-1)?.spec
        : items.find((item) => item.version === version)?.spec;
    if (!spec) throw Error("Unknown preview version");
    return spec;
  }
  save(
    id: string,
    spec: PreviewSpec,
    runId?: string,
    base?: number,
    owner?: { sessionId: string; designId: string },
  ) {
    const prev = this.current(id);
    if (base !== undefined && base !== (prev?.version ?? 0))
      throw Error("Preview changed. Reload and retry.");
    const version = (prev?.version ?? 0) + 1,
      prefs = this.prefs();
    const items = prev ? this.read(id).items : [];
    items.push({ version, spec });
    items.splice(
      0,
      Math.max(
        0,
        items.length - (prefs.historyEnabled ? prefs.historyLimit : 1),
      ),
    );
    const first = spec.design.screens[0];
    const meta: Project = {
      fromSelection: !!spec.source,
      projectId: id,
      sessionId: prev?.sessionId ?? owner?.sessionId ?? id,
      designId: prev?.designId ?? owner?.designId,
      version,
      versions: items.map((r) => r.version),
      title: spec.design.title,
      scene: spec.scene,
      width: first.width,
      height: first.height,
      runId: runId ?? prev?.runId,
    };
    const file = this.path(id);
    mkdirSync(join(this.root, ".local/previews/projects"), {
      recursive: true,
      mode: 0o700,
    });
    writeFileSync(file + ".tmp", JSON.stringify({ meta, items }), {
      mode: 0o600,
    });
    renameSync(file + ".tmp", file);
    this.projects.set(id, meta);
    const i = this.active.get(id);
    if (i) {
      const old = i.spec;
      i.spec = spec;
      this.touch(i);
      if (prefs.liveUpdate || !runId) this.push(i, old);
    }
    this.notify();
    return meta;
  }
  private touch(i: Instance, now = Date.now()) {
    i.service.last = now;
    this.expiry(i);
  }
  private expiry(i: Instance) {
    const timeout = this.prefs().idleTimeoutMinutes;
    i.service.expires = timeout ? i.service.last + timeout * 60000 : null;
    i.service.connections = i.clients.size;
  }
  private send(ws: WebSocket, data: unknown) {
    if (ws.readyState === 1) ws.send(JSON.stringify(data));
  }
  private push(i: Instance, previous?: PreviewSpec) {
    const meta = this.current(i.service.projectId);
    if (!previous || !meta || !this.prefs().liveUpdate) {
      for (const client of i.clients) this.render(client, i);
      return;
    }
    const { source, ids, design, images, ...data } = i.spec;
    const old = new Map(
      previous.design.screens.map((s) => [s.key, JSON.stringify(s)]),
    );
    const changed = design.screens.filter(
      (s) => old.get(s.key) !== JSON.stringify(s),
    );
    const assets =
      JSON.stringify(images) === JSON.stringify(previous.images)
        ? undefined
        : (images ?? {});
    for (const client of i.clients)
      this.send(client, {
        type: "delta",
        base: meta.version - 1,
        version: meta.version,
        versions: meta.versions,
        device: this.prefs().device,
        data,
        images: assets,
        design: { ...design, screens: changed },
        order: design.screens.map((s) => s.key),
      });
  }
  private render(client: WebSocket, i: Instance) {
    const meta = this.current(i.service.projectId);
    const { ids, source, ...spec } = i.spec;
    this.send(client, {
      type: "render",
      spec,
      version: meta?.version,
      versions: meta?.versions,
      device: this.prefs().device,
    });
  }
  private connect(client: WebSocket, i: Instance) {
    i.clients.add(client);
    this.touch(i);
    this.notify();
    this.render(client, i);
    client.on("message", (buf) => {
      if (this.active.get(i.service.projectId) !== i) return;
      if (buf.toString() === "active") {
        this.touch(i);
        this.notify();
        return;
      }
      void this.exclusive(async () => {
        const id = i.service.projectId;
        if (this.active.get(id) !== i) return;
        const input = JSON.parse(buf.toString());
        if (input.type === "refresh") {
          this.render(client, i);
          return;
        }
        if (input.type === "reset") {
          this.reset(id);
          return;
        }
        if (
          this.busy(i.service.sessionId) ||
          input.base !== this.current(id)?.version
        )
          throw Error("Version conflict");
        if (input.type === "restore" && Number.isInteger(input.version)) {
          this.save(id, this.get(id, input.version), undefined, input.base);
        } else if (input.type === "patch") {
          const patch = previewPatch
            .pick({ edits: true, rows: true, balance: true, rewards: true })
            .parse(input.patch);
          this.save(
            id,
            makeSpec(i.spec, this.prefs(), i.spec.locale, patch, i.spec),
            undefined,
            input.base,
          );
        }
      }).catch(() => this.send(client, { type: "conflict" }));
    });
    client.on("error", () => client.terminate());
    client.on("close", () => {
      i.clients.delete(client);
      this.expiry(i);
      this.notify();
    });
  }
  frame(spec?: PreviewSpec, external = false) {
    const dir = join(this.root, "dist/preview");
    const js = readFileSync(join(dir, "index.js"), "utf8").replace(
      /<\/script/gi,
      "<\\/script",
    );
    const css = readFileSync(join(dir, "index.css"), "utf8");
    const data = spec
      ? JSON.stringify({ ...spec, ids: {}, source: undefined }).replace(
          /</g,
          "\\u003c",
        )
      : "null";
    const nonce = randomBytes(18).toString("base64");
    const connect = external ? "ws://127.0.0.1:" + this.port : "'none'";
    return (
      '<!doctype html><html><head><meta charset="utf-8"><meta name="referrer" content="no-referrer"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; script-src \'nonce-' +
      nonce +
      "'; style-src 'unsafe-inline'; img-src data: blob:; connect-src " +
      connect +
      "; base-uri 'none'; form-action 'none'\"><title>Live Preview</title><style>" +
      css +
      '</style></head><body><div id="root"></div><script nonce="' +
      nonce +
      '">window.__snapshot=' +
      data +
      ";window.__external=" +
      external +
      ";" +
      js +
      "</script></body></html>"
    );
  }
  private async bind(port: number) {
    if (port && this.reserved.includes(port)) throw Error("Port in use");
    const match = (url: string | undefined) =>
      [...this.active.values()].find((i) => url === "/p/" + i.key + "/");
    const server = createServer((req, res) => {
      res.setHeader("Cache-Control", "no-store");
      res.setHeader("X-Frame-Options", "DENY");
      res.setHeader("Referrer-Policy", "no-referrer");
      if (
        req.headers.host !== "127.0.0.1:" + this.port ||
        req.method !== "GET" ||
        !match(req.url)
      ) {
        res.writeHead(404);
        res.end();
        return;
      }
      try {
        const html = this.frame(undefined, true);
        res.writeHead(200, { "content-type": "text/html;charset=utf-8" });
        res.end(html);
      } catch {
        res.writeHead(503);
        res.end("Build the preview renderer first");
      }
    });
    server.on("upgrade", (req, socket, head) => {
      const i = match(req.url);
      if (
        !i ||
        req.headers.host !== "127.0.0.1:" + this.port ||
        req.headers.origin !== "http://127.0.0.1:" + this.port
      ) {
        socket.destroy();
        return;
      }
      this.ws.handleUpgrade(req, socket, head, (ws) => this.connect(ws, i));
    });
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(port, "127.0.0.1", resolve);
    });
    return server;
  }
  async check(port: number) {
    if (port === this.port && port) return;
    const probe = await this.bind(port);
    await new Promise<void>((resolve) => probe.close(() => resolve()));
  }
  private close(server?: Server) {
    if (server) {
      server.close();
      server.closeAllConnections();
    }
  }
  async configure(next: PreviewSettings, commit: () => void) {
    const port = next.portMode === "custom" ? next.customPort : 0;
    if (port === undefined) throw Error("Select a preview port");
    const change = port
      ? port !== this.port
      : next.portMode !== this.prefs().portMode;
    const server = this.server && change ? await this.bind(port) : undefined;
    if (
      !this.server &&
      port &&
      (next.portMode !== this.prefs().portMode ||
        port !== this.prefs().customPort)
    )
      await this.check(port);
    try {
      commit();
    } catch (e) {
      this.close(server);
      throw e;
    }
    if (server) {
      this.close(this.server);
      this.attach(server);
      for (const i of this.active.values()) {
        i.service.url = this.url(i.key);
        for (const client of i.clients) {
          client.close(1000, "Port changed");
          setTimeout(() => client.terminate(), 500);
        }
      }
    }
    this.collect();
    this.notify();
  }
  private url(key: string) {
    return "http://127.0.0.1:" + this.port + "/p/" + key + "/";
  }
  private attach(server: Server) {
    this.server = server;
    this.port = (server.address() as { port: number }).port;
  }
  async start(id: string) {
    if (this.closing) throw Error("Runtime stopping");
    const active = this.active.get(id);
    if (active) {
      // Read the head revision even when reusing a running service. Do not
      // broadcast a reset to other reviewers with transient form edits.
      active.spec = this.get(id);
      this.touch(active);
      this.notify();
      return active.service;
    }
    const spec = this.get(id);
    if (!this.server) {
      const prefs = this.prefs();
      this.attach(
        await this.bind(
          prefs.portMode === "custom" ? (prefs.customPort ?? 0) : 0,
        ),
      );
    }
    const key = randomBytes(24).toString("base64url");
    const service: Service = {
      projectId: id,
      sessionId: this.current(id)?.sessionId ?? id,
      id: randomUUID(),
      started: Date.now(),
      last: Date.now(),
      expires: null,
      connections: 0,
      url: this.url(key),
    };
    const i: Instance = { key, service, clients: new Set(), spec };
    this.active.set(id, i);
    this.expiry(i);
    this.timer ??= setInterval(
      () => void this.exclusive(async () => this.collect()),
      10000,
    );

    this.notify();
    return service;
  }
  reset(id: string) {
    const i = this.active.get(id);
    if (i) {
      for (const client of i.clients) this.send(client, { type: "reset" });
      this.touch(i);
      this.push(i);
      this.notify();
    }
  }
  stop(id: string, expected?: string) {
    const i = this.active.get(id);
    if (!i || (expected && expected !== i.service.id)) return;
    this.active.delete(id);
    for (const client of i.clients) {
      this.send(client, { type: "stop" });
      client.close(1000, "Stopped");
      setTimeout(() => client.terminate(), 500);
    }

    if (!this.active.size) {
      this.close(this.server);
      this.server = undefined;
      this.port = 0;
      clearInterval(this.timer);
      this.timer = undefined;
    }
    this.notify();
  }
  stopAll() {
    for (const id of [...this.active.keys()]) this.stop(id);
  }
  removeSession(sessionId: string) {
    this.systems.remove(sessionId);
    for (const p of [...this.projects.values()])
      if (p.sessionId === sessionId) this.remove(p.projectId);
  }
  remove(id: string) {
    this.stop(id);
    rmSync(this.path(id), { force: true });
    this.projects.delete(id);
    this.notify();
  }
  collect(now = Date.now()) {
    for (const [id, i] of this.active) {
      if (this.busy(i.service.sessionId)) this.touch(i, now);
      this.expiry(i);
      if (i.service.expires && now >= i.service.expires) this.stop(id);
    }
    this.notify();
  }
  async dispose() {
    this.closing = true;
    await this.exclusive(async () => {
      this.stopAll();
      this.ws.close();
    });
  }
}
