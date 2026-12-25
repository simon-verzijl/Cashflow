import { useEffect, useMemo, useState } from "react";
import type { Category, Transaction } from "./types";
import { insights } from "./insights";
import "./insights.css";

const format = new Intl.NumberFormat("nl-NL", {
  style: "currency",
  currency: "EUR",
});
const euro = (amount: number) => format.format(amount / 100);
const localDate = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10);
};
const shortDate = (date: string) => date.split("-").reverse().join("-");
export function useInsights(
  transactions: Transaction[],
  categories: Category[],
) {
  const [today, setToday] = useState(localDate);
  useEffect(() => {
    const timer = window.setInterval(() => setToday(localDate()), 60000);
    return () => window.clearInterval(timer);
  }, []);
  return useMemo(
    () => ({
      ...insights(transactions, categories, today),
      today,
      month: new Date(today + "T12:00").toLocaleDateString("nl-NL", {
        month: "long",
        year: "numeric",
      }),
    }),
    [transactions, categories, today],
  );
}
type Data = ReturnType<typeof useInsights>;
type Save = (id: string, value?: number) => void;

export function InsightSummary({
  data,
  open,
}: {
  data: Data;
  open: () => void;
}) {
  const items = [
    data.over.length &&
      (data.over.length === 1
        ? "1 budget overschreden"
        : data.over.length + " budgetten overschreden"),
    data.increases.length &&
      (data.increases.length === 1
        ? "1 mogelijke prijsverhoging"
        : data.increases.length + " mogelijke prijsverhogingen"),
    data.alerts.length &&
      (data.alerts.length === 1
        ? "1 opvallende betaling"
        : data.alerts.length + " opvallende betalingen"),
  ].filter(Boolean);
  if (!items.length) return null;
  return (
    <button className="insight-summary" onClick={open}>
      <strong>Inzichten · {data.month}</strong>
      <span>{items.join(" · ")}</span>
      <b>Bekijk →</b>
    </button>
  );
}

function Payments({ entries }: { entries: Transaction[] }) {
  return (
    <div className="insight-payments">
      {[...entries]
        .sort((a, b) => b.date.localeCompare(a.date))
        .map((t) => (
          <div key={t.id}>
            <time>{shortDate(t.date)}</time>
            <span>
              {t.counterparty}
              <small>{t.description}</small>
            </span>
            <b>{format.format(t.amount)}</b>
          </div>
        ))}
    </div>
  );
}

function BudgetForm({ rows, save }: { rows: Data["budgets"]; save: Save }) {
  const [id, choose] = useState("");
  const [message, setMessage] = useState("");
  const selected = rows.find((r) => r.category.id === id);
  return (
    <form
      className="budget-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (!selected) return;
        const value = new FormData(e.currentTarget)
          .get("budget")!
          .toString()
          .trim();
        const amount = Math.round(Number(value.replace(",", ".")) * 100);
        if (!/^\d{1,9}([,.]\d{1,2})?$/.test(value) || amount <= 0) {
          setMessage(
            "Vul een positief bedrag in met maximaal twee decimalen, bijvoorbeeld 350,50.",
          );
          return;
        }
        save(id, amount);
        setMessage(
          selected.category.name +
            " · " +
            euro(amount) +
            " per maand opgeslagen.",
        );
        choose("");
      }}
    >
      <select
        aria-label="Budgetcategorie"
        required
        value={selected ? id : ""}
        onChange={(e) => {
          choose(e.target.value);
          setMessage("");
        }}
      >
        <option value="">Kies categorie…</option>
        {rows.map((r) => (
          <option key={r.category.id} value={r.category.id}>
            {r.category.name}
          </option>
        ))}
      </select>
      <input
        key={id}
        aria-label="Maandbudget in euro"
        name="budget"
        required
        inputMode="decimal"
        placeholder="Bedrag in euro"
        defaultValue={
          selected?.limit
            ? (selected.limit / 100).toFixed(2).replace(".", ",")
            : ""
        }
      />
      <button className="small-primary">Budget opslaan</button>
      {!!selected?.limit && (
        <button
          className="small-muted"
          type="button"
          onClick={() => {
            save(id);
            choose("");
            setMessage(
              "Budget voor " + selected.category.name + " verwijderd.",
            );
          }}
        >
          Budget verwijderen
        </button>
      )}
      {message && <span role="status">{message}</span>}
    </form>
  );
}

export function Insights({ data, save }: { data: Data; save: Save }) {
  const {
    month,
    today,
    latest,
    recurring,
    alerts,
    budgets,
    actual,
    forecast,
    typical,
    remaining,
    samples,
    monthSpent,
  } = data;
  const active = budgets.filter((r) => r.limit);
  const monthly = recurring.reduce((sum, r) => sum + r.latest, 0);
  return (
    <div className="insights">
      <section className="panel">
        <p className="eyebrow">INZICHTEN · {month.toUpperCase()}</p>
        <h2>Uitgaven dit jaar</h2>
        <p className="muted">
          {latest
            ? "Laatste boeking op " + shortDate(latest) + ". "
            : "Nog geen boekingen. "}
          Exclusief uitgesloten categorieën. Terugbetalingen verlagen de
          uitgaven per categorie.
        </p>
        <div className="insight-stats">
          <div>
            Geboekt in {today.slice(0, 4)}
            <strong>{euro(actual)}</strong>
          </div>
          <div>
            Deze maand<strong>{euro(monthSpent)}</strong>
          </div>
          <div>
            Prognose tot 31 december
            <strong>{forecast === null ? "—" : euro(forecast)}</strong>
          </div>
        </div>
        {forecast === null ? (
          <p>
            Voor de prognose zijn boekingen in elke maand van dit jaar tot nu
            toe en minstens drie eerdere volledige maanden met gegevens nodig.
            {!!latest &&
              !!data.missingMonths.length &&
              " Geen boekingen in: " +
                data.missingMonths
                  .map((m) =>
                    new Date(2020, m - 1, 1).toLocaleDateString("nl-NL", {
                      month: "short",
                    }),
                  )
                  .join(", ") +
                "."}
          </p>
        ) : (
          <details>
            <summary>Hoe is dit geschat?</summary>
            <p>
              Bij het geboekte bedrag komt{" "}
              {euro(forecast - actual - remaining * typical)} voor de rest van
              deze maand en {remaining} × {euro(typical)} voor de maanden
              daarna. Het maandbedrag is de mediaan van {samples.length} maanden
              met boekingen uit de afgelopen zes afgesloten maanden. Ontbrekende
              imports en eenmalige kosten kunnen de schatting vertekenen.
            </p>
          </details>
        )}
      </section>
      <section className="panel">
        <p className="eyebrow">{month.toUpperCase()}</p>
        <h2>Maandbudgetten</h2>
        <p className="muted">
          Stel een vast bedrag per categorie in. Het budget begint elke
          kalendermaand opnieuw. Kies een bestaande categorie om het bedrag aan
          te passen of te verwijderen.
        </p>
        <BudgetForm rows={budgets} save={save} />
        {active.map(({ category, spent, limit, entries }) => (
          <details className="insight-item" key={category.id}>
            <summary>
              <strong>{category.name}</strong>
              <span>
                {euro(spent)} van {euro(limit)}
              </span>
              <b className={spent > limit ? "warning" : ""}>
                {euro(Math.abs(limit - spent))}{" "}
                {spent > limit ? "te veel" : "over"}
              </b>
              <progress
                aria-label={category.name}
                max={limit}
                value={Math.min(spent, limit)}
              />
            </summary>
            {entries.length ? (
              <Payments entries={entries} />
            ) : (
              "Nog geen boekingen deze maand."
            )}
          </details>
        ))}
      </section>
      <section className="panel">
        <h2>Opvallende afschrijvingen</h2>
        <p className="muted">
          Vanaf € 50 én minstens drie keer de mediaan van de afgelopen zes
          afgesloten maanden. Bij minder dan drie afschrijvingen aan dezelfde
          tegenpartij gebruiken we de categorie (minimaal vijf afschrijvingen).
          Een vergelijkbaar bedrag bij dezelfde tegenpartij in minstens twee
          eerdere maanden (±10%) geldt als gebruikelijk.
        </p>
        {!alerts.length && (
          <p>Geen uitschieters gevonden met de beschikbare historie.</p>
        )}
        {alerts.map(({ t, name, baseline, byPayee }) => (
          <details className="insight-item" key={t.id}>
            <summary>
              <strong>{t.counterparty || name}</strong>
              <span>
                {name} · mediaan {byPayee ? "tegenpartij" : "categorie"} {euro(baseline)}
              </span>
              <b className="warning">{format.format(-t.amount)}</b>
            </summary>
            <Payments entries={[t]} />
          </details>
        ))}
      </section>
      <section className="panel">
        <h2>Mogelijke abonnementen en vaste lasten</h2>
        <p className="muted">
          Minstens drie maanden achter elkaar één afschrijving rond dezelfde dag
          bij dezelfde tegenpartij in dezelfde categorie. Vergelijk de laatste
          twee bedragen om een mogelijke prijsverhoging te controleren.
        </p>
        {recurring.length ? (
          <p>
            <strong>{euro(monthly)} per maand</strong> op basis van de laatste
            afschrijvingen.
          </p>
        ) : (
          <p>Nog geen maandelijks patroon herkend.</p>
        )}
        {recurring.map(({ series, latest, previous, increase }) => (
          <details key={series[0].id} className="insight-item">
            <summary>
              <strong>{series[0].counterparty}</strong>
              <span>
                {series.length} maanden · {shortDate(series[0].date)}
              </span>
              <b>
                {euro(latest)} p/m{" "}
                {increase > 0 && (
                  <span className="warning"> · +{euro(increase)}</span>
                )}
              </b>
            </summary>
            <p>
              Vorige betaling {euro(previous)} · laatste betaling {euro(latest)}
            </p>
            <Payments entries={series} />
          </details>
        ))}
      </section>
    </div>
  );
}
