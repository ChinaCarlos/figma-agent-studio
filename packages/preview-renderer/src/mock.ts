import type { Control, PreviewSpec } from "../../shared/src/preview";

type Row = PreviewSpec["rows"][number];

export function claimCredit(control: Control) {
  // Older previews used cost for both credits and debits.
  return control.rewardAmount ?? control.cost ?? 1;
}

function nextId(values: Row[string][]) {
  if (!values.length) return 1;
  if (!values.every((v) => /^\d+$/.test(String(v)))) return;
  const max = Math.max(...values.map(Number));
  if (!Number.isSafeInteger(max + 1)) return;
  if (typeof values[0] === "number") return max + 1;
  const width = Math.max(...values.map((v) => String(v).length));
  return String(max + 1).padStart(width, "0");
}

export function newRow(
  table: Control | undefined,
  rows: Row[],
  draft: Row,
): Row {
  const row = { ...draft };
  for (const column of table?.columns ?? []) {
    const key = column.field;
    if (Object.hasOwn(row, key) && row[key] !== undefined) continue;
    const readOnly = column.editable === false;
    const generated = column.autoIncrement ?? (readOnly && key === "id");
    const fallback =
      column.defaultValue ??
      (readOnly && key === "status" ? column.options?.[0] : undefined);
    const value = generated
      ? nextId(rows.map((r) => r[key]).filter((v) => v !== undefined))
      : fallback;
    if (value !== undefined) row[key] = value;
  }
  return row;
}

export function transaction(
  c: Control,
  amount: number,
  uses: number,
  random: number,
  rewards: string[],
) {
  const limit = c.limit ?? (c.action === "claim" ? 1 : Infinity);
  if (uses >= limit) return { error: "limit" } as const;
  if (uses >= (c.stock ?? Infinity)) return { error: "stock" } as const;
  const cost = c.action === "claim" ? 0 : (c.cost ?? 1);
  if (cost > amount) return { error: "funds" } as const;
  const reward = c.action === "claim" ? claimCredit(c) : 0;
  const record =
    (c.action === "draw"
      ? rewards[Math.floor(random * rewards.length)]
      : undefined) ??
    c.message ??
    c.label;
  return {
    balance: Number((amount - cost + reward).toFixed(8)),
    record,
    uses: uses + 1,
  };
}
