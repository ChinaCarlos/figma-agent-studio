import test from "node:test";
import { previewTools } from "../packages/shared/src/preview.js";
import type { Run } from "../packages/shared/src/index.js";
import assert from "node:assert/strict";
import { mkdtemp, writeFile, symlink, rm } from "node:fs/promises";
import { join, resolve } from "node:path";
import { tmpdir } from "node:os";
import { createServer } from "node:http";
import { once } from "node:events";
import { build } from "esbuild";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { encode, decode } from "msgpackr";
import { parse } from "smol-toml";
import { MANAGED_NODE_EDIT_TOOLS } from "../packages/shared/src/design-edits.js";
import { taskMcp } from "../packages/runtime/src/engines/common.js";
import { SkillLibrary } from "../packages/runtime/src/skills.js";
import {
  approvalResponse,
  isMcpToolApproval,
  managedDesignToolConfig,
} from "../packages/runtime/src/approvals.js";

test(
  "published MCP catalog accurately declares reads and writes, and both failed read tools reach the bridge",
  { timeout: 20000 },
  async (t) => {
    const directory = await mkdtemp(join(tmpdir(), "studio-mcp-policy-"));
    const calls: any[] = [];
    const http = createServer(async (req, res) => {
      const chunks: Buffer[] = [];
      for await (const chunk of req) chunks.push(chunk);
      const call = decode(Buffer.concat(chunks));
      calls.push(call);
      res.setHeader("content-type", "application/msgpack");
      res.end(
        encode({
          ok: true,
          data:
            call.tool === "get_document"
              ? { id: "page", children: [] }
              : { design: null, nodes: [] },
        }),
      );
    });
    http.listen(0, "127.0.0.1");
    await once(http, "listening");
    const port = (http.address() as { port: number }).port;
    t.after(async () => {
      http.close();
      await rm(directory, { recursive: true, force: true });
    });
    const root = resolve(import.meta.dirname, "..");
    await writeFile(
      join(directory, "bridge.config.json"),
      JSON.stringify({ runtimePort: port }),
    );
    await writeFile(join(directory, "package.json"), '{"type":"module"}');
    await symlink(
      join(root, "node_modules"),
      join(directory, "node_modules"),
      "dir",
    );
    await build({
      entryPoints: [join(root, "packages/mcp/src/index.ts")],
      outfile: join(directory, "dist/mcp/index.js"),
      bundle: true,
      platform: "node",
      format: "esm",
      packages: "external",
      logLevel: "silent",
    });
    const client = new Client({ name: "mcp-policy-test", version: "1" });
    const transport = new StdioClientTransport({
      command: process.execPath,
      args: [join(directory, "dist/mcp/index.js")],
      stderr: "pipe",
    });
    t.after(() => client.close());
    await client.connect(transport);
    const catalog = (await client.listTools()).tools;
    for (const tool of catalog)
      assert.equal(
        typeof tool.annotations?.readOnlyHint,
        "boolean",
        `${tool.name} must declare its actual effect`,
      );
    const byName = new Map(catalog.map((tool) => [tool.name, tool]));
    assert.ok(byName.has("search_ui_ux_pro_max"));
    const library = new SkillLibrary(join(directory, "skills"), undefined, []);
    const taskTools = async () => {
      const config = taskMcp({
        root: directory,
        port,
        token: "test-task",
        skills: library.session(),
      });
      const task = new Client({ name: "studio-task", version: "1" });
      try {
        await task.connect(new StdioClientTransport(config));
        return (await task.listTools()).tools.map((tool) => tool.name);
      } finally {
        await task.close();
      }
    };
    const baseTools = await taskTools();
    assert.ok(baseTools.includes("search_design_skills"));
    assert.ok(!baseTools.includes("search_ui_ux_pro_max"));
    await library.importFile({
      name: "SKILL.md",
      data: Buffer.from(
        "---\nname: ui-ux-pro-max\ndescription: Design data\n---\nUse targeted queries.",
      ).toString("base64"),
    });
    assert.ok((await taskTools()).includes("search_ui_ux_pro_max"));
    library.enable(library.view().sources[0].id, false);
    assert.deepEqual(await taskTools(), baseTools);
    for (const name of [
      "get_document",
      "read_design",
      "get_selection",
      "get_screenshot",
      "list_files",
    ]) {
      assert.equal(byName.get(name)?.annotations?.readOnlyHint, true);
      assert.equal(byName.get(name)?.annotations?.destructiveHint, false);
    }
    for (const name of [
      "apply_design",
      "refresh_annotations",
      ...MANAGED_NODE_EDIT_TOOLS,
      "set_node_locked",
      "delete_nodes",
      "save_screenshots",
    ]) {
      assert.equal(byName.get(name)?.annotations?.readOnlyHint, false);
      assert.equal(byName.get(name)?.annotations?.destructiveHint, true);
    }
    for (const name of ["get_document", "read_design"]) {
      const result = await client.callTool({
        name,
        arguments: name === "get_document" ? { depth: 1 } : {},
      });
      assert.notEqual(result.isError, true);
    }
    assert.deepEqual(
      calls.map((c) => c.tool),
      ["get_document", "read_design"],
    );
    for (const name of previewTools) {
      assert.ok(!byName.has(name));
      assert.ok(!baseTools.includes(name));
    }
    const scoped = new Client({ name: "preview-task", version: "1" });
    t.after(() => scoped.close());
    const run: Run = {
      id: "test",
      status: "running",
      mode: "design",
      startedAt: "",
      events: [],
      prompt: "preview",
    };
    await scoped.connect(
      new StdioClientTransport(
        taskMcp({ root: directory, token: "test-task", port, run }),
      ),
    );
    const list = (await scoped.listTools()).tools;
    for (const name of previewTools)
      assert.ok(list.some((item) => item.name === name));
    // Provider tool APIs require an object, never a tuple array, in "items".
    for (const name of [
      "apply_design",
      "preview_design_changes",
      "apply_design_patch",
    ]) {
      const tool = list.find((t) => t.name === name);
      assert.ok(tool);
      const found = new Set<string>();
      function inspect(value: unknown) {
        if (!value || typeof value !== "object") return;
        for (const [key, field] of Object.entries(value)) {
          if (key === "items")
            assert.ok(
              !Array.isArray(field),
              name + " contains unsupported tuple items",
            );
          if (key === "corners" || key === "padding") {
            found.add(key);
            assert.equal(field.minItems, 4);
            assert.equal(field.maxItems, 4);
          }
          inspect(field);
        }
      }
      inspect(tool.inputSchema);
      assert.deepEqual([...found].sort(), ["corners", "padding"]);
    }
    const searchInput = {
      query: "管理后台",
      stage: "preview",
      offset: 0,
      limit: 3,
    };
    const search = await scoped.callTool({
      name: "search_design_skills",
      arguments: searchInput,
    });
    assert.notEqual(search.isError, true);
    assert.deepEqual(calls.at(-1), searchInput);
    const plan = {
      plan: {
        scene: "OP",
        complexity: "standard",
        modules: ["Members"],
        states: ["Empty"],
        stages: ["figma", "preview", "review"],
        checks: ["Filters"],
      },
      source: "new",
      output: "figma_and_html",
      title: "Member management",
    };
    const route = await scoped.callTool({
      name: "begin_design_task",
      arguments: plan,
    });
    assert.notEqual(route.isError, true);
    assert.deepEqual(calls.at(-1), { tool: "begin_design_task", input: plan });
    const patch = { rows: [{ name: "Example", active: true, count: 4 }] };
    for (const name of [
      "get_preview_status",
      "read_preview",
      "validate_preview",
    ]) {
      const input = name === "validate_preview" ? patch : {};
      const response = await scoped.callTool({ name, arguments: input });
      assert.notEqual(response.isError, true);
      assert.deepEqual(calls.at(-1), { tool: name, input });
    }
  },
);

const mcpRequest = {
  method: "mcpServer/elicitation/request",
  params: {
    serverName: "figma_studio",
    mode: "form",
    _meta: {
      codex_approval_kind: "mcp_tool_call",
      persist: ["session", "always"],
    },
    requestedSchema: { type: "object", properties: {} },
  },
};
test("Codex MCP confirmations use elicitation actions and never persist global permission", () => {
  assert.equal(isMcpToolApproval(mcpRequest.method, mcpRequest.params), true);
  assert.deepEqual(approvalResponse(mcpRequest, { accept: true }), {
    action: "accept",
    content: null,
    _meta: null,
  });
  assert.deepEqual(approvalResponse(mcpRequest, { accept: false }), {
    action: "decline",
    content: null,
    _meta: null,
  });
  assert.deepEqual(approvalResponse(mcpRequest, {}), {
    action: "decline",
    content: null,
    _meta: null,
  });
  for (const params of [
    { ...mcpRequest.params, serverName: "other" },
    { ...mcpRequest.params, mode: "url" },
    { ...mcpRequest.params, _meta: {} },
    {
      ...mcpRequest.params,
      requestedSchema: {
        type: "object",
        properties: { secret: { type: "string" } },
      },
    },
  ]) {
    assert.equal(isMcpToolApproval(mcpRequest.method, params), false);
    assert.throws(() =>
      approvalResponse({ ...mcpRequest, params }, { accept: true }),
    );
  }
  assert.deepEqual(
    approvalResponse(
      { method: "item/fileChange/requestApproval", params: {} },
      { accept: true },
    ),
    { decision: "accept" },
  );
});

test("only a scoped design task preauthorizes managed artifacts and styling; deletion/export remain reviewed", () => {
  assert.equal(managedDesignToolConfig("plan", "task-token"), "");
  assert.equal(managedDesignToolConfig("design", ""), "");
  assert.equal(managedDesignToolConfig(undefined, "task-token"), "");
  const config = parse(
    `server={enabled=true${managedDesignToolConfig("design", "task-token")}}`,
  ) as any;
  assert.deepEqual(
    Object.keys(config.server.tools).sort(),
    [
      ...previewTools,
      "apply_design",
      "refresh_annotations",
      ...MANAGED_NODE_EDIT_TOOLS,
    ].sort(),
  );
  for (const name of MANAGED_NODE_EDIT_TOOLS)
    assert.equal(config.server.tools[name].approval_mode, "approve");
  for (const name of [
    "delete_nodes",
    "create_frame",
    "save_screenshots",
    "set_node_locked",
  ])
    assert.equal(config.server.tools[name], undefined);
  assert.equal(config.server.tools.apply_design.approval_mode, "approve");
  assert.equal(config.server.default_tools_approval_mode, undefined);
});
