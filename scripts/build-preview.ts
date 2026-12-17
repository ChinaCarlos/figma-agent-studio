import { stamp } from "./build-id.js";
import { build } from "esbuild";
import { resolve } from "node:path";
import postcss from "postcss";
import tailwind from "tailwindcss";
import { readFile, writeFile } from "node:fs/promises";
export async function buildPreview(root: string) {
  await build({
    entryPoints: [resolve(root, "packages/preview-renderer/src/index.tsx")],
    bundle: true,
    banner: { js: stamp },
    format: "iife",
    platform: "browser",
    minify: true,
    legalComments: "inline",
    target: "es2020",
    define: { "process.env.NODE_ENV": '"production"' },
    outfile: resolve(root, "dist/preview/index.js"),
  });
  const css = resolve(root, "dist/preview/index.css");
  const result = await postcss([
    tailwind({
      content: [resolve(root, "packages/preview-renderer/src/**/*.tsx")],
      corePlugins: { preflight: false },
    }),
  ]).process("@tailwind utilities;", { from: undefined });
  await writeFile(css, (await readFile(css, "utf8")) + "\n" + result.css);
}
