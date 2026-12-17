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
