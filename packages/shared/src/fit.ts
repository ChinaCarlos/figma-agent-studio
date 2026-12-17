import type { Design, DesignNode } from "./index";
import { styled, type Tokens } from "./design-system";

export function fitButtons(
  design: Design,
  tokens: Tokens | undefined,
  measure: (text: DesignNode) => Promise<number>,
  changed?: Set<string>,
) {
  const warnings: string[] = [];
  async function visit(
    nodes: DesignNode[],
    width: number,
    page: string,
    flex = false,
  ) {
    for (const button of nodes) {
      const children = button.children ?? [];
      const labels = children.filter((n) => n.type === "text");
      const label = labels[0];
      if (
        !flex &&
        !button.layout &&
        button.role === "button" &&
        labels.length === 1 &&
        (!changed || changed.has(page + "/" + label.key)) &&
        label.text &&
        !label.text.includes("\n") &&
        label.textFit !== "TRUNCATE"
      ) {
        const delta = Math.ceil(
          (await measure(styled(label, tokens))) - label.width,
        );
        if (delta > 0) {
          const right = button.x + button.width;
          let leftBound = 0,
            rightBound = width;
          for (const n of nodes) {
            if (
              n === button ||
              n.hidden ||
              n.y + n.height <= button.y ||
              n.y >= button.y + button.height
            )
              continue;
            if (n.x >= right) rightBound = Math.min(rightBound, n.x - 4);
            else if (n.x + n.width <= button.x)
              leftBound = Math.max(leftBound, n.x + n.width + 4);
          }
          if (
            rightBound - leftBound < button.width + delta ||
            (button.maxWidth ?? 4000) < button.width + delta
          ) {
            warnings.push(page + "/" + button.key);
          } else {
            const shift = right > width / 2 ? delta : 0;
            button.x = Math.max(
              leftBound,
              Math.min(button.x - shift, rightBound - button.width - delta),
            );
            button.width += delta;
            for (const n of children)
              if (n !== label && n.x >= label.x + label.width - 1) n.x += delta;
            label.width += delta;
          }
        }
      }
      if (children.length)
        await visit(children, button.width, page, !!button.layout);
    }
  }
  return (async () => {
    for (const p of design.screens) await visit(p.children, p.width, p.key);
    return warnings;
  })();
}
