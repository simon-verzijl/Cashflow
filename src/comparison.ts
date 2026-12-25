import type { Category, Transaction } from "./types";

export type ComparisonMode = "year" | "previous";
const day = 86400000;
const stamp = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export function referenceRange(start: string, end: string, mode: ComparisonMode) {
  const first = Date.parse(start);
  const after = Date.parse(end) + day;
  if (mode === "year") {
    const shift = (value: string) => {
      const d = new Date(value);
      const year = d.getUTCFullYear() - 1;
      const month = d.getUTCMonth();
      const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
      return stamp(Date.UTC(year, month, Math.min(last, d.getUTCDate())));
    };
    const monthEnd = new Date(after).getUTCDate() === 1 && start.endsWith("-01");
    const priorEnd = monthEnd ? stamp(Date.parse(shift(stamp(after))) - day) : shift(end);
    return [shift(start), priorEnd];
  }
  // Whole months stay whole, even across February and daylight saving changes.
  const a = new Date(first), b = new Date(after);
  if (a.getUTCDate() === 1 && b.getUTCDate() === 1) {
    const months = (b.getUTCFullYear() - a.getUTCFullYear()) * 12 + b.getUTCMonth() - a.getUTCMonth();
    return [stamp(Date.UTC(a.getUTCFullYear(), a.getUTCMonth() - months, 1)), stamp(first - day)];
  }
  return [stamp(first - (after - first)), stamp(first - day)];
}

export function compareExpenses(transactions: Pick<Transaction, "date" | "amount" | "categoryId">[],
  categories: Category[], start: string, end: string, mode: ComparisonMode) {
  const [from, to] = referenceRange(start, end, mode);
  const names = new Map(categories.filter(c => !c.excludeFromSummary).map(c => [c.id, c.name]));
  names.set("__uncategorized__", "Niet gecategoriseerd");
  const sums = new Map<string, { current: number; prior: number }>();
  let hasCurrent = false, hasPrior = false, earliest = "";
  for (const t of transactions) {
    if (!earliest || t.date < earliest) earliest = t.date;
    const current = t.date >= start && t.date <= end;
    const prior = t.date >= from && t.date <= to;
    hasCurrent ||= current;
    hasPrior ||= prior;
    const id = t.categoryId || "__uncategorized__";
    if ((!current && !prior) || !names.has(id)) continue;
    const sum = sums.get(id) ?? {current: 0, prior: 0};
    const cents = Math.round(t.amount * 100);
    if (current) sum.current -= cents;
    if (prior) sum.prior -= cents;
    sums.set(id, sum);
  }
  let currentTotal = 0, priorTotal = 0;
  const rows = Array.from(sums, ([id, sum]) => {
    const current = Math.max(0, sum.current), prior = Math.max(0, sum.prior);
    currentTotal += current;
    priorTotal += prior;
    return {id, name: names.get(id)!, current, prior, delta: current - prior};
  }).filter(r => r.delta !== 0).sort((a,b) => Math.abs(b.delta) - Math.abs(a.delta));
  return {from, to, rows, currentTotal, priorTotal, hasCurrent, hasPrior, earliest};
}
