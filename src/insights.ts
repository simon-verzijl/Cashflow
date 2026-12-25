import type { Category, Transaction } from "./types";

export function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length
    ? Math.round(
        (sorted[mid] + sorted[Math.floor((sorted.length - 1) / 2)]) / 2,
      )
    : 0;
}
const cents = (t: Transaction) => -Math.round(t.amount * 100);
const monthIndex = (date: string) =>
  Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)) - 1;
const day = (t: Transaction) => Number(t.date.slice(8, 10));
const sameDay = (a: Transaction, b: Transaction) =>
  Math.abs(day(a) - day(b)) <= 6;

function recurringSeries(group: Transaction[], month: number) {
  const monthly = new Map<number, Transaction[]>();
  for (const t of group) {
    const m = monthIndex(t.date);
    const entries = monthly.get(m) ?? [];
    entries.push(t);
    monthly.set(m, entries);
  }
  const last = monthly.has(month) ? month : month - 1;
  const series: Transaction[] = [];
  for (let m = last; m >= last - 5; m--) {
    const payments = monthly.get(m);
    if (
      payments?.length !== 1 ||
      (series.length && !sameDay(series[0], payments[0]))
    )
      break;
    series.push(payments[0]);
  }
  if (series.length < 3) return;
  const latest = cents(series[0]);
  const previous = cents(series[1]);
  if (
    Math.abs(cents(series[2]) - previous) > previous * 0.05 ||
    latest > previous * 2 ||
    latest < previous * 0.5
  )
    return;
  return {
    latest,
    previous,
    series,
    increase: latest > previous ? latest - previous : 0,
  };
}

function payeeKey(t: Transaction) {
  const name = t.counterparty.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  const iban = t.counterpartyIban?.replace(/\s/g, "").toUpperCase();
  const key = name || (iban && "iban:" + iban);
  return key ? JSON.stringify([t.categoryId, key]) : "";
}

export function insights(
  transactions: Transaction[],
  categories: Category[],
  today: string,
) {
  const month = monthIndex(today);
  const year = today.slice(0, 4);
  const included = categories.filter((c) => !c.excludeFromSummary);
  const names = new Map(included.map((c) => [c.id, c.name]));
  const net = new Map<string, number>();
  const current = new Map<string, Transaction[]>();
  const merchants = new Map<string, Transaction[]>();
  const history = new Map<string, number[]>();
  const payeeHistory = new Map<string, Transaction[]>();
  const months = new Set<number>();
  const ytd = new Map<string, number>();
  let latest = "",
    earliest = "";
  for (const t of transactions) {
    if (t.date > today) continue;
    if (!earliest || earliest > t.date) earliest = t.date;
    if (latest < t.date) latest = t.date;
    const m = monthIndex(t.date);
    if (m < month - 6 && !t.date.startsWith(year)) continue;
    if (m < month) months.add(m);
    const id = t.categoryId || "";
    if (id && !names.has(id)) continue;
    if (t.date.startsWith(year)) ytd.set(id, (ytd.get(id) ?? 0) + cents(t));
    if (m < month - 6) continue;
    const key = id + "/" + m;
    net.set(key, (net.get(key) ?? 0) + cents(t));
    if (m === month) {
      const entries = current.get(id) ?? [];
      entries.push(t);
      current.set(id, entries);
    }
    if (t.amount >= 0) continue;
    if (m < month) {
      const amounts = history.get(id) ?? [];
      amounts.push(cents(t));
      history.set(id, amounts);
      const payee = payeeKey(t);
      if (payee) {
        const payments = payeeHistory.get(payee) ?? [];
        payments.push(t);
        payeeHistory.set(payee, payments);
      }
    }
    const name = t.counterparty.trim().replace(/\s+/g, " ").toLowerCase();
    if (!name) continue;
    const merchant = JSON.stringify([id, name, t.counterpartyIban || ""]);
    const group = merchants.get(merchant) ?? [];
    group.push(t);
    merchants.set(merchant, group);
  }
  const recurring = [...merchants.values()]
    .flatMap((group) => {
      const match = recurringSeries(group, month);
      return match ? [match] : [];
    })
    .sort((a, b) => b.increase - a.increase || b.latest - a.latest);
  const alerts = [...current.entries()]
    .flatMap(([id, entries]) => {
      const sample = history.get(id) ?? [];
      if (!id) return [];
      const categoryMedian = sample.length >= 5 ? median(sample) : null;
      return entries.flatMap((t) => {
        const amount = cents(t);
        if (amount < 5000) return [];
        const prior = payeeHistory.get(payeeKey(t)) ?? [];
        // One provider can bill both a cheap mobile plan and a home subscription.
        const similarMonths = new Set(
          prior.filter(p => Math.abs(cents(p) - amount) <= cents(p) * 0.1)
            .map(p => monthIndex(p.date)),
        );
        if (similarMonths.size >= 2) return [];
        const byPayee = prior.length >= 3;
        const baseline = byPayee ? median(prior.map(cents)) : categoryMedian;
        if (baseline === null || amount < 3 * baseline) return [];
        return [{ t, baseline, name: names.get(id)!, byPayee }];
      });
    })
    .sort((a, b) => a.t.amount - b.t.amount);
  const budgets = included
    .map((category) => {
      const entries = current.get(category.id) ?? [];
      const spent = Math.max(0, net.get(category.id + "/" + month) ?? 0);
      const limit = category.monthlyBudgetCents ?? 0;
      return { category, entries, spent, limit };
    })
    .sort(
      (a, b) =>
        Number(!!b.limit) - Number(!!a.limit) ||
        a.category.name.localeCompare(b.category.name, "nl"),
    );
  const total = (values: Iterable<number>) =>
    Array.from(values).reduce((sum, v) => sum + Math.max(0, v), 0);
  const actual = total(ytd.values());
  const samples = [...months]
    .filter(
      (m) =>
        m >= month - 6 &&
        (m > monthIndex(earliest) || earliest.endsWith("-01")),
    )
    .sort((a, b) => a - b);
  const ids = [...names.keys(), ""];
  const typical = median(
    samples.map((m) => total(ids.map((id) => net.get(id + "/" + m) ?? 0))),
  );
  const monthSpent = total(ids.map((id) => net.get(id + "/" + month) ?? 0));
  const remaining = 11 - (month % 12);
  const missingMonths = Array.from(
    { length: month % 12 },
    (_, i) => i + 1,
  ).filter((n) => !months.has(Number(year) * 12 + n - 1));
  const lastDay = new Date(Date.parse(today) + 86400000).getUTCDate() === 1;
  const forecast =
    !missingMonths.length &&
    samples.length >= 3 &&
    latest.startsWith(today.slice(0, 7))
      ? actual +
        typical * remaining +
        (lastDay ? 0 : Math.max(0, typical - monthSpent))
      : null;
  const over = budgets.filter((b) => b.limit && b.spent > b.limit);
  const increases = recurring.filter((r) => r.increase);
  return {
    recurring,
    alerts,
    budgets,
    over,
    increases,
    actual,
    forecast,
    typical,
    monthSpent,
    latest,
    samples,
    remaining,
    missingMonths,
  };
}
