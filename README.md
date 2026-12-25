# Cashflow

Cashflow is a local-first personal finance app for importing bank transactions, assigning categories, and exploring spending and income over time. The interface is in Dutch.

## Features

- Import Rabobank CSV exports and Nationale-Nederlanden PDF statements.
- In the Mac app, enable Rabobank sync under Export/Import to check every six hours while open. After 30 minutes, reopening or focusing the app offers a manual refresh. Manual refresh uses ipify to obtain your public IP for Enable Banking.
- Review transactions and assign categories manually or with reusable automatic rules.
- Search, filter, sort, and bulk-update transactions.
- Explore totals and trends by date and category, with clickable charts and PNG export.
- Export and restore a JSON backup of the app's data.
- Use the app in a browser or as a standalone macOS app.

## Run locally

Requirements: Node.js and npm.

```bash
npm install
npm run dev
```

Vite prints the local address in the terminal (typically `http://localhost:5173`). To create and serve a production build:

```bash
npm run build
npm run preview
```

## macOS app

Run the Electron app locally:

```bash
npm run app
```

Build a macOS DMG and ZIP package:

```bash
npm run app:mac
```

Packages are written to `dist/`. The current build target is Apple Silicon (`arm64`). The app is not signed or notarized, so macOS may require you to open it via Control-click → **Open** the first time.

## Your data and privacy

Transactions, categories, rules, and preferences are stored locally in the browser's IndexedDB and local storage. There is no Cashflow account, application server, cloud sync, or upload of financial data.

The browser version and macOS app have separate local storage profiles; data does not move between them automatically. The macOS DMG/ZIP contains the application, not your financial data. Use **Export/Import** in Cashflow to create a JSON backup or restore data.

## Development

```bash
npm run build
```

The build runs TypeScript compilation and the Vite production build. There is currently no automated test suite. See [`AGENTS.md`](AGENTS.md) for development conventions and [`PROJECT_CONTEXT.md`](PROJECT_CONTEXT.md) for a detailed implementation handoff.

## Technology

- React and TypeScript
- Vite
- IndexedDB for local persistence
- Electron for the macOS desktop wrapper
- `html2canvas` for chart export


## Cashflow via Codex op macOS

Installeer Cashflow vanaf v1.0.33. Installeer bij een nieuwe checkout de aparte MCP-server vanuit de projectmap met `npm ci --prefix mcp`. Registreer hem met `codex mcp add cashflow -- node "$PWD/mcp/server.mjs"` en herstart Codex. De projectmap moet beschikbaar blijven.

Vanaf v1.0.43 geldt **MCP-toegang** voor lezen en wijzigen. Klik op de naam voor het lokale logboek met tijdstip en toolnaam. Vanaf v1.0.44 toont het logboek ook de volledige ontvangen parameters inclusief standaardwaarden.

De server gebruikt stdio en een lokale Unix-socket die alleen tijdens het delen beschikbaar is. Andere processen onder dezelfde macOS-gebruiker kunnen die socket ook lezen. Codex kan resultaten naar het model sturen. Namen en omschrijvingen kunnen persoonsgegevens bevatten. Zet delen uit in de header of sluit het venster om toegang te stoppen.

Vanaf v1.0.38 zijn ook categorieen, regels, regel_voorbeeld, te_beoordelen, individuele categoriewijzigingen en lokale backups beschikbaar.

Vanaf Cashflow 1.0.45 ondersteunen `regel_voorbeeld`, `regel_toevoegen` en `regel_wijzigen` de optie `regex: true`. Gebruik bijvoorbeeld `Q[- ]Park` zonder schuine strepen. Nieuwe regels zoeken standaard op gewone tekst. Wijzigen behoudt de bestaande instelling tenzij je `regex` meegeeft. Test patronen eerst met `regel_voorbeeld`.

Met `regel_verwijderen` en één id uit `regels` verwijder je de regel definitief. De volgorde van de overige regels en bestaande transacties blijven behouden. Gebruik `regel_wijzigen` met `actief: false` om alleen uit te schakelen.
Met MCP-toegang kunnen ook andere lokale processen onder dezelfde gebruiker gegevens lezen en wijzigen.
Gebruik de id uit te_beoordelen binnen dezelfde app-sessie. Een nieuwe zoekwaarde of veld vervangt de bestaande regelvoorwaarden voor tekst door één letterlijke zoekterm. Bedraggrenzen blijven behouden. Regelwijzigingen gelden voor volgende imports.
