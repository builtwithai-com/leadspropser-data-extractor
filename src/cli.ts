#!/usr/bin/env node
/**
 * CLI for Lead Prosper data export.
 *
 * Usage:
 *   pnpm export --all                          # Export everything (all accounts)
 *   pnpm export --campaigns                    # Campaigns + buyers only
 *   pnpm export --leads --start 2026-01-01     # Include leads
 *   pnpm export --account myaccount            # Specific account
 *   pnpm export --campaign-id 27992            # Specific campaign
 *
 * Accounts configured in accounts.json:
 *   [
 *     { "name": "buyleads", "email": "...", "password": "..." },
 *     { "name": "other-co", "email": "...", "password": "..." }
 *   ]
 *
 * Or via env vars for single account:
 *   LEADSPROSPER_LOGIN=email
 *   LEADSPROSPER_PASSWORD=password
 */

import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'fs'
import { resolve, dirname } from 'path'
import { LeadProsperClient } from './client.js'
import { LeadProsperExporter } from './exporter.js'

interface AccountConfig {
  name: string
  email: string
  password: string
}

function loadEnv() {
  for (const base of [process.cwd(), resolve(dirname(new URL(import.meta.url).pathname), '..')]) {
    const envPath = resolve(base, '.env.local')
    if (existsSync(envPath)) {
      const lines = readFileSync(envPath, 'utf8').split('\n')
      for (const line of lines) {
        const trimmed = line.trim()
        if (!trimmed || trimmed.startsWith('#')) continue
        const eqIdx = trimmed.indexOf('=')
        if (eqIdx === -1) continue
        const key = trimmed.substring(0, eqIdx)
        const val = trimmed.substring(eqIdx + 1)
        if (!process.env[key]) process.env[key] = val
      }
      return
    }
  }
}

function loadAccounts(): AccountConfig[] {
  // Try accounts.json first
  const accountsPath = resolve(process.cwd(), 'accounts.json')
  if (existsSync(accountsPath)) {
    return JSON.parse(readFileSync(accountsPath, 'utf8'))
  }

  // Fall back to env vars
  loadEnv()
  const email = process.env.LEADSPROSPER_LOGIN
  const password = process.env.LEADSPROSPER_PASSWORD
  if (!email || !password) {
    console.error('No accounts configured.')
    console.error('Create accounts.json or set LEADSPROSPER_LOGIN/LEADSPROSPER_PASSWORD in .env.local')
    process.exit(1)
  }

  // Derive account name from email
  const name = email.split('@')[0].replace(/[^a-zA-Z0-9]/g, '-')
  return [{ name, email, password }]
}

function parseArgs() {
  const args = process.argv.slice(2)
  const flags: Record<string, string | boolean> = {}

  for (let i = 0; i < args.length; i++) {
    const arg = args[i]
    if (arg.startsWith('--')) {
      const key = arg.substring(2)
      const next = args[i + 1]
      if (next && !next.startsWith('--')) {
        flags[key] = next
        i++
      } else {
        flags[key] = true
      }
    }
  }
  return flags
}

async function exportAccount(account: AccountConfig, flags: Record<string, string | boolean>) {
  console.log(`\n${'='.repeat(60)}`)
  console.log(`Account: ${account.name} (${account.email})`)
  console.log('='.repeat(60))

  const client = new LeadProsperClient({
    email: account.email,
    password: account.password,
  })
  const exporter = new LeadProsperExporter(client)

  await client.login()

  const outDir = resolve(process.cwd(), 'output', account.name)
  mkdirSync(outDir, { recursive: true })

  const exportAll = flags['all'] === true
  const exportCampaigns = exportAll || flags['campaigns'] === true || flags['campaign-id'] !== undefined
  const exportLeads = exportAll || flags['leads'] === true
  const exportClients = exportAll || flags['clients'] === true
  const exportAccounting = exportAll || flags['accounting'] === true

  const campaignIds = flags['campaign-id']
    ? [parseInt(flags['campaign-id'] as string, 10)]
    : undefined

  const result = await exporter.exportAll({
    campaigns: exportCampaigns,
    leads: exportLeads,
    clients: exportClients,
    accounting: exportAccounting,
    stats: exportAll,
    campaignIds,
    leadsStartDate: flags['start'] as string | undefined,
    leadsEndDate: flags['end'] as string | undefined,
    timezone: (flags['tz'] as string) ?? 'America/Los_Angeles',
    onLeadsBatch: ({ campaignId, campaignName, leads }) => {
      const slug = campaignName.replace(/[^a-zA-Z0-9]/g, '_').toLowerCase()
      const leadsDir = resolve(outDir, 'leads')
      mkdirSync(leadsDir, { recursive: true })
      const leadsPath = resolve(leadsDir, `${campaignId}_${slug}.json`)
      writeFileSync(leadsPath, JSON.stringify({
        campaign_id: campaignId,
        campaign_name: campaignName,
        leads_count: leads.length,
        leads,
      }, null, 2))
      console.log(`    Saved ${leads.length} leads to ${leadsPath}`)
    },
  })

  // Write main export
  const outPath = resolve(outDir, 'export.json')
  writeFileSync(outPath, JSON.stringify(result, null, 2))

  // Write per-campaign files for easier consumption
  for (const c of result.campaigns) {
    const slug = c.campaign.name.replace(/[^a-zA-Z0-9]/g, '_').toLowerCase()
    const campaignDir = resolve(outDir, 'campaigns', `${c.campaign.id}_${slug}`)
    mkdirSync(campaignDir, { recursive: true })

    writeFileSync(resolve(campaignDir, 'campaign.json'), JSON.stringify(c.campaign, null, 2))
    writeFileSync(resolve(campaignDir, 'fields.json'), JSON.stringify(c.fields, null, 2))
    writeFileSync(resolve(campaignDir, 'buyers.json'), JSON.stringify(c.buyers_detail, null, 2))
    writeFileSync(resolve(campaignDir, 'suppliers.json'), JSON.stringify(c.connections.suppliers, null, 2))
    if (c.integrations.length) writeFileSync(resolve(campaignDir, 'integrations.json'), JSON.stringify(c.integrations, null, 2))
    if (c.triggers.length) writeFileSync(resolve(campaignDir, 'triggers.json'), JSON.stringify(c.triggers, null, 2))
  }

  if (result.clients.length) {
    writeFileSync(resolve(outDir, 'clients.json'), JSON.stringify(result.clients, null, 2))
  }
  if (result.accounting.length) {
    writeFileSync(resolve(outDir, 'accounting.json'), JSON.stringify(result.accounting, null, 2))
  }

  // Summary
  const sizeKb = (Buffer.byteLength(JSON.stringify(result)) / 1024).toFixed(1)
  console.log(`\nExport saved to ${outDir}/ (${sizeKb} KB)`)
  console.log(`  Campaigns: ${result.campaigns.length}`)
  for (const c of result.campaigns) {
    const buyerCount = c.buyers_detail.length
    const supplierCount = c.connections.suppliers.length
    console.log(`    ${c.campaign.name} (${c.campaign.id}): ${supplierCount} suppliers, ${buyerCount} buyers`)
  }
  console.log(`  Clients: ${result.clients.length}`)
  console.log(`  Accounting: ${result.accounting.length}`)
}

async function main() {
  const flags = parseArgs()

  if (flags['help'] === true || Object.keys(flags).length === 0) {
    console.log(`
leadprosper-export — Export all your data from Lead Prosper

Usage:
  pnpm export --all                          Export everything
  pnpm export --campaigns                    Campaigns, buyers, posting specs
  pnpm export --leads                        Leads data (current month)
  pnpm export --leads --start 2026-01-01     Leads with date range
  pnpm export --clients                      Client list
  pnpm export --accounting                   Invoicing/accounting
  pnpm export --campaign-id 27992            Specific campaign only
  pnpm export --account myaccount            Specific account only

Config:
  accounts.json    Multi-account config (see README)
  .env.local       Single account (LEADSPROSPER_LOGIN, LEADSPROSPER_PASSWORD)

Output:
  output/<account>/export.json               Full export
  output/<account>/campaigns/<id>/           Per-campaign files
  output/<account>/clients.json              Client list
  output/<account>/accounting.json           Invoicing
`)
    process.exit(0)
  }

  const exportAll = flags['all'] === true
  const hasExportFlag = exportAll || flags['campaigns'] || flags['leads'] || flags['clients'] || flags['accounting'] || flags['campaign-id']
  if (!hasExportFlag) {
    console.error('Specify what to export: --all, --campaigns, --leads, --clients, --accounting')
    process.exit(1)
  }

  const accounts = loadAccounts()
  const targetAccount = flags['account'] as string | undefined

  const filteredAccounts = targetAccount
    ? accounts.filter(a => a.name === targetAccount)
    : accounts

  if (filteredAccounts.length === 0) {
    console.error(`Account "${targetAccount}" not found in accounts.json`)
    process.exit(1)
  }

  for (const account of filteredAccounts) {
    await exportAccount(account, flags)
  }

  console.log('\nDone.')
}

main().catch(err => {
  console.error('Export failed:', err.message)
  process.exit(1)
})
