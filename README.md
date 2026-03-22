# leadprosper-data-scraper

Export all your data from [Lead Prosper](https://leadprosper.io). Campaigns, fields, buyers (with posting specs + filters), leads, clients, and accounting.

Works by calling Lead Prosper's internal API — no browser automation needed.

## Setup

```bash
git clone https://github.com/builtwithai-com/leadspropser-data-extractor.git
cd leadspropser-data-extractor
pnpm install
```

### Single account

Create `.env.local`:

```
LEADSPROSPER_LOGIN=you@example.com
LEADSPROSPER_PASSWORD=your-password
```

### Multiple accounts

Create `accounts.json` (see `accounts.example.json`):

```json
[
  { "name": "my-company", "email": "user@example.com", "password": "..." },
  { "name": "other-co", "email": "other@example.com", "password": "..." }
]
```

## Usage

```bash
# Export everything (all accounts)
pnpm export --all

# Campaigns only (fields, buyers, posting specs, filters)
pnpm export --campaigns

# Include leads data
pnpm export --leads
pnpm export --leads --start 2025-01-01 --end 2025-12-31

# Specific campaign
pnpm export --campaign-id 27992

# Specific account (when using accounts.json)
pnpm export --all --account my-company

# Just clients or accounting
pnpm export --clients
pnpm export --accounting
```

## Claude Code skill

This repo includes a [Claude Code](https://claude.com/claude-code) skill. If you use Claude Code, just open this project and run:

```
/leadprosper-export
```

It will walk you through setting up credentials and exporting data interactively.

## Output structure

```
output/
  <account-name>/
    export.json                    # Full combined export
    clients.json                   # All clients
    accounting.json                # Invoicing data
    campaigns/
      <id>_<name>/
        campaign.json              # Campaign config
        fields.json                # Field definitions
        buyers.json                # Buyers with posting specs + filters
        suppliers.json             # Supplier connections
        integrations.json          # Integrations (if any)
        triggers.json              # Triggers (if any)
    leads/
      <id>_<name>.json             # Leads per campaign
```

## What gets exported

| Section | Data |
|---|---|
| **Campaigns** | Name, type, distribution method, settings, caps |
| **Fields** | All campaign fields — name, type, format, required/optional, flags |
| **Buyers** | Posting specs (URLs, payloads, headers, response mappings), ping/post config, pricing, caps, pause status |
| **Buyer filters** | State filters, field conditions, computed field rules |
| **Suppliers** | Connection config, pricing, caps |
| **Leads** | All lead data with field values, buyer responses, status, timestamps |
| **Clients** | Company, contact info, campaign counts |
| **Accounting** | Invoicing — amounts owed/due per client per campaign |
| **Stats** | Daily stats snapshots per campaign |

## Programmatic usage

```typescript
import { LeadProsperClient, LeadProsperExporter } from './src/index.js'

const client = new LeadProsperClient({
  email: 'you@example.com',
  password: 'your-password',
})

await client.login()

const exporter = new LeadProsperExporter(client)

// Export specific campaign
const campaigns = await exporter.listCampaigns()
const campaign = await exporter.exportCampaign(campaigns[0])
console.log(campaign.buyers_detail) // Full buyer posting specs

// Get leads
const leads = await exporter.getLeads(27992, '2025-01-01', '2025-12-31')

// Get all clients
const clients = await exporter.getClients()
```

## API documentation

This repo includes a complete **OpenAPI 3.1.0 spec** (`openapi.yaml`) covering all 232 Lead Prosper private-API endpoints — reverse-engineered from the app's Ziggy route table.

**271 operations** across 28 endpoint groups:

| Group | Endpoints | Examples |
|---|---|---|
| Campaigns | 40+ | CRUD, pause/resume, migrate, import buyers/fields |
| Buyers & Connections | 25+ | Posting specs, filters, static fields, webhooks, bids |
| Leads | 6 | Search/filter, export, repost, return |
| Triggers | 14 | CRUD, actions, pause/resume, clone |
| Monitoring | 10 | Alerts, targets, settings, history |
| Team Members | 10 | Invite, permissions, roles |
| Billing & Wallet | 20 | Subscription, invoices, payments, cards |
| Integrations | 10 | Google Sheets, external services |
| Stats & Reports | 12 | Dashboard, daily revenue, activity, exports |
| Clients | 10 | CRUD, property keys, buyer portal |
| + 18 more groups | | Logs, tags, notes, views, suppliers, 2FA, etc. |

View the full spec: [`openapi.yaml`](openapi.yaml)

## How it works

Lead Prosper doesn't have a public API, but its frontend calls internal endpoints at `/private-api/*`. This tool authenticates via the same login flow (Laravel session + CSRF) and calls those endpoints directly.

No browser automation, no Puppeteer, no Selenium — just HTTP requests.

## Built with AI

This tool was built entirely with [Claude Code](https://claude.com/claude-code) — from reverse-engineering the API to writing the TypeScript library.

Learn more at [builtwithai.com](https://builtwithai.com)

## License

MIT
