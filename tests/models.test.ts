import test from "node:test";
import assert from "node:assert/strict";
import {
  ModelCatalogCache,
  readModelCatalog,
} from "../packages/runtime/src/models.js";
import {
  resolveModelSelection,
  savedModelSelection,
  type ModelCatalog,
} from "../packages/shared/src/models.js";
import { resumeDesignThread } from "../packages/runtime/src/thread-context.js";

const catalog: ModelCatalog = {
  defaultModel: "model-a",
  configuredEffort: "high",
  models: [
    {
      model: "model-a",
      displayName: "Model A",
      efforts: ["low", "high"],
      defaultEffort: "low",
    },
    {
      model: "model-b",
      displayName: "Model B",
      efforts: ["low", "medium"],
      defaultEffort: "medium",
    },
  ],
};
test("CLI discovery paginates and exposes only public model fields", async () => {
  const calls: any[] = [];
  const result = await readModelCatalog(
    {
      call: async (method, params) => {
        calls.push({ method, params });
        if (method === "config/read")
          return {
            config: {
              model: "company-model",
              model_reasoning_effort: "high",
              token: "secret",
              model_providers: { secret: true },
            },
            layers: ["private"],
          };
        return {
          data: [
            {
              model: params.cursor ? "second" : "first",
              displayName: "Model",
              isDefault: !params.cursor,
              supportedReasoningEfforts: [
                { reasoningEffort: "low" },
                { reasoningEffort: "unknown" },
              ],
              defaultReasoningEffort: "low",
              token: "secret",
            },
          ],
          nextCursor: params.cursor ? null : "page-2",
        };
      },
    },
    "/work",
  );
  assert.equal(result.defaultModel, "company-model");
  assert.equal(result.configuredEffort, "high");
  assert.equal(result.models.length, 3);
  assert.deepEqual(result.models[1].efforts, ["low"]);
  assert.equal(result.models[0].configuredOnly, true);
  assert.equal(JSON.stringify(result).includes("secret"), false);
  assert.deepEqual(
    calls.map((c) => c.method),
    ["model/list", "model/list", "config/read"],
  );
  assert.equal(calls[1].params.cursor, "page-2");
  assert.equal(calls[2].params.cwd, "/work");
});
test("defaults honor CLI config; incompatible or stale choices cannot silently change requests", () => {
  assert.deepEqual(resolveModelSelection(catalog, {}), {
    model: "model-a",
    effort: "high",
  });
  assert.deepEqual(resolveModelSelection(catalog, { model: "model-b" }), {
    model: "model-b",
    effort: "medium",
  });
  assert.deepEqual(
    resolveModelSelection(catalog, { model: "model-a", effort: "low" }),
    { model: "model-a", effort: "low" },
  );
  assert.throws(
    () => resolveModelSelection(catalog, { model: "old" }),
    /模型已不可用/,
  );
  assert.throws(
    () => resolveModelSelection(catalog, { model: "model-b", effort: "high" }),
    /不支持/,
  );
  assert.deepEqual(
    savedModelSelection({ model: "model-b", effort: "medium" }),
    { model: "model-b", effort: "medium" },
  );
  assert.deepEqual(
    savedModelSelection({ model: "model-b", token: "secret" }),
    {},
  );
  assert.deepEqual(savedModelSelection({ effort: "unsupported" }), {});
});
test("discovery rejects repeated cursors and malformed catalogs", async () => {
  await assert.rejects(
    readModelCatalog(
      { call: async () => ({ data: [], nextCursor: "loop" }) },
      "/work",
    ),
    /分页异常/,
  );
  await assert.rejects(
    readModelCatalog({ call: async () => ({ models: [] }) }, "/work"),
    /无效的模型列表/,
  );
});
test("catalog requests coalesce, cache successful reads, and retry failed refreshes", async () => {
  let reads = 0;
  let fails = false;
  const cache = new ModelCatalogCache(async () => {
    reads++;
    if (fails) throw Error("offline");
    return catalog;
  });
  assert.deepEqual(await Promise.all([cache.get(), cache.get()]), [
    catalog,
    catalog,
  ]);
  await cache.get();
  assert.equal(reads, 1);
  fails = true;
  await assert.rejects(cache.get(true), /offline/);
  fails = false;
  await cache.get(true);
  assert.equal(reads, 3);
});
test("model switches reach CLI start/resume without losing history or duplicating instructions", async () => {
  const calls: any[] = [];
  const agent = {
    call: async (method: string, params: any) => {
      calls.push({ method, params });
      return { thread: { id: "same-thread" } };
    },
  };
  const session = await resumeDesignThread(agent, {}, "/work", "design rules", {
    model: "model-a",
    effort: "high",
  });
  assert.equal(calls[0].params.model, "model-a");
  assert.deepEqual(calls[0].params.config, { model_reasoning_effort: "high" });
  calls.length = 0;
  const resumed = await resumeDesignThread(
    agent,
    session,
    "/work",
    "design rules",
    { model: "model-b", effort: "medium" },
  );
  assert.deepEqual(resumed, session);
  assert.deepEqual(calls, [
    {
      method: "thread/resume",
      params: {
        cwd: "/work",
        sandbox: "workspace-write",
        approvalPolicy: "on-request",
        model: "model-b",
        config: { model_reasoning_effort: "medium" },
        threadId: "same-thread",
      },
    },
  ]);
});
