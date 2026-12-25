import test from "node:test";
import assert from "node:assert/strict";
import { insights } from "../src/insights.ts";

const categories = [
  { id: "a", name: "Media", monthlyBudgetCents: 1500 },
  { id: "b", name: "Bank", excludeFromSummary: true },
];
const tx = (date, amount = -10, categoryId = "a") => ({
  date,
  amount,
  categoryId,
  counterparty: "TV",
  counterpartyIban: "",
});
const rows = [
  "2026-01-01",
  "2026-02-02",
  "2026-03-03",
  "2026-04-02",
  "2026-05-01",
].map((d) => tx(d));
const analyze = (inputs) => insights(inputs, categories, "2026-06-15");

test("multiple subscriptions at one provider do not make a normal bill an outlier", () => {
  const bill = (date, amount) => ({ ...tx(date, amount), counterparty: "KPN B.V." });
  const history = rows.flatMap(({date}) => [
    bill(date, -8.57), bill(date, -8.57), bill(date, -65),
  ]);
  const normal = {...bill("2026-06-09", -65.25), counterparty: "KPN BV"};
  assert.equal(analyze([...history, normal]).alerts.length, 0);
  assert.equal(analyze([...history, bill("2026-06-09", -250)]).alerts.length, 1);
});

test("prefer provider history and label category fallback for new providers", () => {
  const bills = rows.slice(0, 3).map(t => ({...t, counterparty:"KPN", amount:-65}));
  const high = {...tx("2026-06-09", -200), counterparty:"KPN"};
  const [alert] = analyze([...rows, ...bills, high]).alerts;
  assert.equal(alert.baseline, 6500);
  assert.equal(alert.byPayee, true);
  assert.equal(analyze([...rows, high]).alerts[0].byPayee, false);
});

test("monthly increases require consecutive recurring debits", () => {
  const data = analyze([...rows, tx("2026-06-02", -12)]);
  assert.equal(data.increases[0].increase, 200);
  assert.equal(data.recurring.length, 1);
  assert.equal(
    analyze([rows[1], rows[2], rows[4], tx("2026-06-02")]).recurring.length,
    0,
  );
  assert.equal(
    analyze([...rows, tx("2026-06-02"), tx("2026-06-03")]).recurring.length,
    0,
  );
});
test("budget nets refunds without hiding unusual payments", () => {
  const entries = [
    ...rows,
    tx("2026-06-04", -100),
    tx("2026-06-05", -200, "b"),
    tx("2026-06-29", -70),
  ];
  assert.equal(analyze(entries).over.length, 1);
  const result = analyze([...entries, tx("2026-06-08", 89.95)]);
  assert.equal(result.budgets[0].spent, 1005);
  assert.equal(result.over.length, 0);
  assert.equal(result.alerts.length, 1);
  assert.equal(result.alerts[0].baseline, 1000);
  assert.equal(result.forecast, 12005);
});
test("forecast fills only the remainder and requires history", () => {
  assert.equal(analyze([...rows, tx("2026-06-03", -4)]).forecast, 12000);
  assert.equal(analyze(rows).forecast, null);
  assert.equal(analyze([...rows.slice(1), tx("2026-06-03")]).forecast, null);
  assert.equal(analyze([]).forecast, null);
});
test("December 31 does not add projected expenses", () => {
  const history = Array.from({ length: 12 }, (_, i) =>
    tx("2026-" + String(i + 1).padStart(2, "0") + "-01", i === 11 ? -2 : -10),
  );
  assert.equal(insights(history, categories, "2026-12-31").forecast, 11200);
});
