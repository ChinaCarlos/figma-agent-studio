import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { releaseHistorySchema } from "../packages/shared/src/updates.js";

export function checkRelease(root: string) {
  const read = (path: string) =>
    JSON.parse(readFileSync(resolve(root, path), "utf8"));
  const product = read("package.json");
  const mcp = read("packages/mcp/package.json");
  const history = releaseHistorySchema.parse(read("packages/mcp/version.json"));
  const head = history[0];
  if (
    head.version !== mcp.version ||
    head.components.plugin !== product.version ||
    head.components.runtime !== product.version ||
    mcp.version !== product.version
  )
    throw new Error(
      "Product, MCP and version.json release versions must match.",
    );
  if (mcp.publishConfig.tag !== (head.channel === "beta" ? "beta" : "latest"))
    throw new Error("npm tag must match the release channel.");
  if (!mcp.files.includes("version.json"))
    throw new Error("version.json must be included in the npm package.");
  return history;
}

export function prepareRelease(root: string) {
  const history = checkRelease(root);
  const changelog =
    "# 更新记录\n\n<!-- 由 version.json 自动生成，请修改 JSON 后重新构建。 -->\n\n" +
    history
      .map(
        (release) =>
          `## ${release.version} — ${release.releasedAt}\n\n${release.notes["zh-CN"].map((note) => `- ${note}`).join("\n")}\n`,
      )
      .join("\n");
  writeFileSync(resolve(root, "packages/mcp/CHANGELOG.md"), changelog);
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  checkRelease(resolve(import.meta.dirname, ".."));
  console.log("发布版本与 version.json 校验通过。");
}
