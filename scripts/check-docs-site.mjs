import { readdir, readFile, access } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const output = path.join(root, "docs-site/doc_build");
const base = "/figma-agent-studio/";
const origin = "https://chinacarlos.github.io";
async function walk(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  return (
    await Promise.all(
      entries.map((entry) =>
        entry.isDirectory()
          ? walk(path.join(directory, entry.name))
          : path.join(directory, entry.name),
      ),
    )
  ).flat();
}
const pages = (await walk(output)).filter((file) => file.endsWith(".html"));
const failures = new Set();
let checked = 0;
for (const file of pages) {
  const relative = path.relative(output, file).split(path.sep).join("/");
  const url = `${origin}${base}${relative}`;
  const dom = new JSDOM(await readFile(file, "utf8"), { url });
  const document = dom.window.document;
  if (!document.title || !document.querySelector('meta[name="description"]'))
    failures.add(`${relative}: missing page metadata`);
  for (const element of document.querySelectorAll(
    "a[href], img[src], script[src], link[href]",
  )) {
    const attr = element.getAttribute("href") ?? element.getAttribute("src");
    if (
      !attr ||
      attr.startsWith("#") ||
      /^(?:data:|mailto:|javascript:)/i.test(attr)
    )
      continue;
    const target = new URL(attr, url);
    if (target.origin !== origin) continue;
    if (!target.pathname.startsWith(base)) {
      failures.add(`${relative}: outside Pages base: ${attr}`);
      continue;
    }
    let local = decodeURIComponent(target.pathname.slice(base.length));
    if (!local || local.endsWith("/")) local += "index.html";
    const dest = path.join(output, local);
    try {
      await access(dest);
      checked++;
    } catch {
      failures.add(`${relative}: missing ${local}`);
    }
  }
  dom.window.close();
}
if (pages.length < 20)
  failures.add("Expected user and developer documentation to be generated.");
if (failures.size) throw new Error([...failures].join("\n"));
console.log(
  `Checked ${pages.length} HTML pages and ${checked} local links/assets under ${base}.`,
);
