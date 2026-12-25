import test from "node:test";
import assert from "node:assert/strict";
import { compareExpenses, referenceRange } from "../src/comparison.ts";

test("calendar months and custom ranges across leap day", () => {
  assert.deepEqual(referenceRange("2025-02-01", "2025-02-28", "year"), ["2024-02-01", "2024-02-29"]);
  assert.deepEqual(referenceRange("2024-03-01", "2024-03-31", "previous"), ["2024-02-01", "2024-02-29"]);
  assert.deepEqual(referenceRange("2024-02-01", "2024-02-29", "year"), ["2023-02-01", "2023-02-28"]);
  assert.deepEqual(referenceRange("2024-03-01", "2024-03-10", "previous"), ["2024-02-20", "2024-02-29"]);
});

test("net expenses across pages include refunds, omit transfers and keep prior-only categories", () => {
  const tx = (categoryId, amount, date = "2026-03-12") => ({categoryId, amount, date});
  const result = compareExpenses([
    ...Array.from({length: 300}, () => tx("food", -0.10)),
    tx("food", 5), tx("bank", -400), tx(null, -2), tx("other", -50, "2025-03-12")
  ], [{id:"food"}, {id:"bank",excludeFromSummary:true}, {id:"other"}], "2026-03-01","2026-03-31","year");
  assert.equal(result.currentTotal, 2700);
  assert.equal(result.priorTotal, 5000);
  assert.deepEqual(result.rows.map(r => r.delta), [-5000,2500,200]);
});

test("missing history is distinct from zero spending", () => {
  const r = compareExpenses([{date:"2026-01-01", amount:4, categoryId:null}], [], "2026-01-01", "2026-01-31", "year");
  assert.equal(r.hasCurrent,true);
  assert.equal(r.hasPrior,false);
  assert.equal(r.currentTotal,0);
});
