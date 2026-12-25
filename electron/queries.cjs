const cents = row => Math.round(row.amount * 100);
function summarize(rows) {
  let credits = 0, debits = 0;
  for (const row of rows) {
    const n = cents(row);
    if (n > 0) credits += n;
    else debits += n;
  }
  return { aantal: rows.length, bij: credits / 100, af: debits / 100, netto: (credits + debits) / 100 };
}

module.exports = ({ transactions, history }, { tool, args }) => {
  if (tool === "importhistorie") return history.slice(0, 20);
  const terms = (args.zoek || "").toLowerCase().split("|").map(s => s.trim()).filter(Boolean);
  const rows = transactions.filter(t =>
    (args.inclusiefUitgesloten || !t.excluded) &&
    (!args.van || t.date >= args.van) && (!args.tot || t.date <= args.tot) &&
    (!args.categorie || t.category.toLowerCase() === args.categorie.toLowerCase()) &&
    (!terms.length || terms.some(term => (t.counterparty + " " + t.description).toLowerCase().includes(term)))
  );
  const totaal = summarize(rows);
  if (tool === "overzicht") {
    const groups = new Map();
    for (const row of rows) {
      const key = args.per === "maand" ? row.date.slice(0,7) : row.category;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(row);
    }
    return { totaal, groepen: Array.from(groups, ([naam, items]) => ({naam, ...summarize(items)}))
      .sort((a,b) => args.per === "maand" ? a.naam.localeCompare(b.naam) : a.netto - b.netto) };
  }
  if (tool !== "transacties") throw Error();
  rows.sort((a,b) => args.grootste ? Math.abs(b.amount) - Math.abs(a.amount) : b.date.localeCompare(a.date));
  return { totaal, transacties: rows.slice(args.offset, args.offset + Math.min(args.limiet, 50)) };
};
