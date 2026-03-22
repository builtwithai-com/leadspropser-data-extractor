---
name: leadprosper-export
description: Export data from Lead Prosper accounts — campaigns, buyers (posting specs, filters), leads, clients, accounting. Supports multiple accounts. Uses internal API, no browser needed.
allowed-tools: Bash(tsx:*), Bash(pnpm:*), Bash(node:*), Bash(cat:*), Bash(ls:*), Bash(find:*), Bash(du:*), Bash(grep:*), Read, Write, Edit, AskUserQuestion
---

# Lead Prosper Data Export

Export all data from Lead Prosper accounts via their internal API.

## What can be exported

| Data | Flag | Description |
|---|---|---|
| Campaigns | `--campaigns` | Campaign config, fields, distribution method, settings |
| Buyers | (included with campaigns) | Full posting specs (URLs, payloads, headers, response mappings), filters, static fields, webhooks, caps, pricing |
| Suppliers | (included with campaigns) | Supplier connections, pricing, caps |
| Leads | `--leads` | All lead data with field values, buyer responses, status |
| Clients | `--clients` | Company, contact info, campaign counts |
| Accounting | `--accounting` | Invoicing — amounts owed/due per client |
| Everything | `--all` | All of the above + stats + tags |

## Interactive flow

### Step 1: Determine what the user wants

Use AskUserQuestion if unclear:
```
What data do you need from Lead Prosper?
- All data (campaigns, buyers, leads, clients, accounting)
- Just campaigns and buyer configs
- Just leads for a specific campaign or date range
- Specific campaign by ID
```

### Step 2: Check account config

```bash
# Check if accounts are configured
if [ -f accounts.json ]; then
  echo "Multi-account config found:"
  cat accounts.json | python3 -c "import json,sys; [print(f'  - {a[\"name\"]} ({a[\"email\"]})') for a in json.load(sys.stdin)]"
elif [ -f .env.local ]; then
  echo "Single account:"
  grep LEADSPROSPER_LOGIN .env.local
else
  echo "No accounts configured"
fi
```

If no accounts configured, ask the user for credentials:
```
I need Lead Prosper credentials. Please provide:
1. Email
2. Password

For multiple accounts, I'll create an accounts.json file.
For a single account, I'll use .env.local.
```

Create the appropriate config file:

**Single account** → `.env.local`:
```
LEADSPROSPER_LOGIN=user@example.com
LEADSPROSPER_PASSWORD=the-password
```

**Multiple accounts** → `accounts.json`:
```json
[
  { "name": "account-name", "email": "user@example.com", "password": "..." }
]
```

### Step 3: Run the export

```bash
# Install deps if needed
[ -d node_modules ] || pnpm install

# Run export based on user request
pnpm export --all                              # Everything
pnpm export --campaigns                        # Campaigns + buyers
pnpm export --leads                            # Leads (current month)
pnpm export --leads --start 2025-01-01         # Leads with date range
pnpm export --campaign-id 27992                # Specific campaign
pnpm export --account my-company               # Specific account
pnpm export --clients                          # Just clients
pnpm export --accounting                       # Just accounting
```

### Step 4: Present results

After export completes, summarize what was exported:

```bash
# Show output structure
find output/ -name "*.json" -type f | head -30

# Show sizes
du -sh output/*/

# Quick summary
python3 -c "
import json, glob
for f in sorted(glob.glob('output/*/export.json')):
    d = json.load(open(f))
    print(f'Campaigns: {len(d.get(\"campaigns\",[]))}')
    for c in d.get('campaigns',[]):
        buyers = len(c.get('buyers_detail',[]))
        print(f'  {c[\"campaign\"][\"name\"]} ({c[\"campaign\"][\"id\"]}): {buyers} buyers')
    print(f'Clients: {len(d.get(\"clients\",[]))}')
    print(f'Accounting: {len(d.get(\"accounting\",[]))}')
"
```

Tell the user where the files are and what's in them:
- `output/<account>/export.json` — full combined export
- `output/<account>/campaigns/<id>_<name>/buyers.json` — buyer posting specs
- `output/<account>/campaigns/<id>_<name>/fields.json` — field definitions
- `output/<account>/leads/<id>_<name>.json` — lead data (if exported)

### Step 5: Help with the data (optional)

If the user wants to analyze or transform the data, help them:

**Find a specific buyer's posting spec:**
```bash
python3 -c "
import json, glob
for f in sorted(glob.glob('output/*/campaigns/*/buyers.json')):
    buyers = json.load(open(f))
    for b in buyers:
        name = b['connection'].get('nickname') or b['connection']['client'].get('company','?')
        print(f'{b[\"connection\"][\"id\"]}: {name}')
"
```

**Get all buyer POST URLs:**
```bash
python3 -c "
import json, glob
for f in glob.glob('output/*/campaigns/*/buyers.json'):
    buyers = json.load(open(f))
    for b in buyers:
        rs = b['connection'].get('remote_settings') or {}
        name = b['connection'].get('nickname') or '?'
        url = rs.get('url') or rs.get('post',{}).get('url') or rs.get('ping',{}).get('url') or 'n/a'
        print(f'{name}: {url}')
"
```

## Programmatic usage

For custom scripts, the library can be imported directly:

```typescript
import { LeadProsperClient, LeadProsperExporter } from './src/index.js'

const client = new LeadProsperClient({ email: '...', password: '...' })
await client.login()

const exporter = new LeadProsperExporter(client)
const campaigns = await exporter.listCampaigns()
const data = await exporter.exportCampaign(campaigns[0])
```

## API reference

A complete OpenAPI 3.1.0 spec lives at `openapi.yaml` in the project root — 271 operations across 232 endpoints, reverse-engineered from Lead Prosper's Ziggy route table. Covers all private-api endpoints including campaigns, buyers, leads, triggers, monitoring, billing, team members, integrations, and more.

When answering questions about Lead Prosper's API capabilities, read `openapi.yaml` for the full endpoint inventory.

## Notes

- The tool uses Lead Prosper's internal `/private-api/` endpoints (same ones their frontend uses)
- No browser automation needed — pure HTTP requests
- Rate-limited to 300ms between requests by default
- Sessions expire — the tool logs in fresh each run
- Leads can be very large — use `--leads` with date ranges to limit
- Passwords with special characters (like `$`) are handled correctly
