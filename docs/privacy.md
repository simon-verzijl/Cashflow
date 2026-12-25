# Cashflow privacy notice

Cashflow is a personal finance app for the owner's own accounts. It uses account identifiers, dates, amounts, counterparties, descriptions, categories, rules and import history to organise transactions and show spending trends.

## Storage and deletion

The Mac app stores these records locally in its application profile. They remain until removed. Clearing transactions may leave account labels, rules and import history behind. To remove all local records, delete the app profile after closing Cashflow. Exported backups and source files are separate and must be deleted separately.

## When information leaves the Mac

- The bank and Enable Banking process authorisation and account data for linked accounts. Access can be revoked via [Enable Banking](https://enablebanking.com/data-sharing-consents/).
- When you click “Nu synchroniseren”, Cashflow contacts [ipify](https://www.ipify.org/) to determine your public IP address. Cashflow sends no bank data to ipify. It supplies your IP address and app user agent to Enable Banking for the manual request. Scheduled synchronisation does not contact ipify.
- MCP access enables reading and editing by local processes running as your user. Codex may send data to the AI provider. The Mac app records tool names and timestamps locally in mcp-calls.jsonl. From v1.0.44 this includes full request parameters (potentially search terms, account numbers and transaction IDs) in plain text, excluding response data.
- Loading fonts from Google Fonts may share network information such as the IP address with Google.

