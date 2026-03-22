/**
 * Lead Prosper Exporter
 * Pulls all data from a Lead Prosper account via private-api.
 */

import { LeadProsperClient } from './client.js'
import type {
  LPCampaign, LPClient, LPConnection, LPField, LPFilter,
  LPInvoice, LPLead, LPStatsSnapshot,
  CampaignExport, FullExport,
} from './types.js'

export interface ExportOptions {
  /** Export campaign configs, fields, buyers, posting specs (default: true) */
  campaigns?: boolean
  /** Export all leads data (default: false — can be very large) */
  leads?: boolean
  /** Date range for leads (default: current month) */
  leadsStartDate?: string
  leadsEndDate?: string
  /** Timezone for leads/stats (default: America/Los_Angeles) */
  timezone?: string
  /** Export client list (default: true) */
  clients?: boolean
  /** Export accounting/invoicing (default: true) */
  accounting?: boolean
  /** Export stats snapshots (default: true) */
  stats?: boolean
  /** Specific campaign IDs to export (default: all) */
  campaignIds?: number[]
  /** Callback when leads are fetched for a campaign (for streaming large datasets) */
  onLeadsBatch?: (data: { campaignId: number; campaignName: string; leads: LPLead[] }) => void
}

export class LeadProsperExporter {
  private client: LeadProsperClient

  constructor(client: LeadProsperClient) {
    this.client = client
  }

  private log(msg: string) {
    console.log(msg)
  }

  // ── Campaigns ──

  async listCampaigns(): Promise<LPCampaign[]> {
    return this.client.api<LPCampaign[]>('campaigns?forSelect=1')
  }

  async getCampaign(id: number): Promise<LPCampaign> {
    return this.client.api<LPCampaign>(`campaigns/${id}`)
  }

  async getCampaignFields(id: number): Promise<LPField[]> {
    return this.client.api<LPField[]>(`campaigns/${id}/fields`)
  }

  async getCampaignConnections(id: number): Promise<{ connections: LPConnection[]; campaign: LPCampaign }> {
    return this.client.api(`campaigns/${id}/connections`)
  }

  async getCampaignComputedFields(id: number): Promise<any[]> {
    return this.client.api(`campaigns/${id}/computed_fields`)
  }

  async getCampaignIntegrations(id: number): Promise<any[]> {
    return this.client.api(`campaigns/${id}/integrations`)
  }

  async getCampaignTriggers(id: number): Promise<any[]> {
    return this.client.api(`campaigns/${id}/triggers`)
  }

  // ── Buyer-specific ──

  async getBuyerFilters(campaignId: number, connectionId: number): Promise<LPFilter[]> {
    const data = await this.client.api<{ filters: LPFilter[] }>(`filters/${campaignId}/${connectionId}`)
    return data.filters ?? []
  }

  async getBuyerStaticFields(campaignId: number, connectionId: number): Promise<any[]> {
    const data = await this.client.api<{ fields: any[] }>(`static-fields/${campaignId}/${connectionId}`)
    return data.fields ?? []
  }

  async getBuyerWebhooks(campaignId: number, connectionId: number): Promise<any[]> {
    try {
      return await this.client.api(`campaigns/webhooks/${campaignId}/${connectionId}`)
    } catch {
      return []
    }
  }

  // ── Leads ──

  async getLeads(
    campaignId: number,
    startDate: string,
    endDate: string,
    tz: string = 'America/Los_Angeles',
    onBatch?: (batch: LPLead[], total: string) => void,
  ): Promise<LPLead[]> {
    const allLeads: LPLead[] = []
    let searchAfter: any = null

    while (true) {
      const body: Record<string, any> = {
        campaign: campaignId,
        startDate,
        endDate,
        tz,
        searchType: 'standard',
        filters: {},
      }
      if (searchAfter) {
        body.search_after = searchAfter
      }

      const data = await this.client.apiPost<{
        hits: LPLead[]
        search_after: any
        total: string
        limit: number
      }>('leads/filter', body)

      allLeads.push(...data.hits)
      onBatch?.(data.hits, data.total)

      if (!data.search_after || data.hits.length < data.limit) break
      searchAfter = data.search_after
    }

    return allLeads
  }

  // ── Clients ──

  async getClients(): Promise<LPClient[]> {
    const allClients: LPClient[] = []
    let page = 1
    while (true) {
      const data = await this.client.api<{ clients: LPClient[]; total_count: number }>(
        `clients?page=${page}&q.id.sort=asc`
      )
      allClients.push(...data.clients)
      if (allClients.length >= data.total_count) break
      page++
    }
    return allClients
  }

  // ── Accounting ──

  async getInvoicing(startDate: string, endDate: string, tz: string = 'America/Los_Angeles'): Promise<LPInvoice[]> {
    return this.client.api<LPInvoice[]>(
      `invoicing?start_date=${startDate}&end_date=${endDate}&timezone=${encodeURIComponent(tz)}`
    )
  }

  // ── Stats ──

  async getStats(date: string, tz: string = 'America/Los_Angeles'): Promise<LPStatsSnapshot[]> {
    return this.client.api<LPStatsSnapshot[]>(
      `stats/v3/dashboard?q.type=direct_post&q.filter.interval=${date},${date},${tz}`
    )
  }

  // ── Tags ──

  async getTags(): Promise<any[]> {
    const data = await this.client.api<{ tags: any[] }>('tags')
    return data.tags ?? []
  }

  // ── Full campaign export ──

  async exportCampaign(campaign: LPCampaign): Promise<CampaignExport> {
    this.log(`  Exporting campaign: ${campaign.name} (${campaign.id})`)

    // Fetch full campaign to get linked_id (not in list response)
    const fullCampaign = await this.getCampaign(campaign.id)
    const mainId = fullCampaign.id
    const linkedId = fullCampaign.linked_id

    // Fetch campaign data
    const [fields, computedFields, integrations, triggers] = await Promise.all([
      this.getCampaignFields(mainId),
      this.getCampaignComputedFields(mainId).catch(() => []),
      this.getCampaignIntegrations(mainId).catch(() => []),
      this.getCampaignTriggers(mainId).catch(() => []),
    ])

    // Get connections for main campaign (suppliers)
    const mainConns = await this.getCampaignConnections(mainId).catch(() => ({ connections: [], campaign }))

    // Get connections for linked campaign (buyers) if it exists
    let buyerConns: LPConnection[] = []
    let linkedCampaign: LPCampaign | null = null
    let buyerCampaignId = mainId

    if (linkedId) {
      const linkedData = await this.getCampaignConnections(linkedId).catch(() => null)
      if (linkedData) {
        buyerConns = linkedData.connections
        linkedCampaign = await this.getCampaign(linkedId).catch(() => null)
        buyerCampaignId = linkedId
      }
    } else {
      // Single campaign — buyers and suppliers in same connections
      buyerConns = mainConns.connections
    }

    // Fetch per-buyer details
    const buyersDetail = []
    for (let i = 0; i < buyerConns.length; i++) {
      const conn = buyerConns[i]
      this.log(`    Buyer ${i + 1}/${buyerConns.length}: ${conn.nickname || conn.client?.company || conn.id}`)

      const [filters, staticFields, webhooks] = await Promise.all([
        this.getBuyerFilters(buyerCampaignId, conn.id).catch(() => []),
        this.getBuyerStaticFields(buyerCampaignId, conn.id).catch(() => []),
        this.getBuyerWebhooks(buyerCampaignId, conn.id).catch(() => []),
      ])

      buyersDetail.push({ connection: conn, filters, static_fields: staticFields, webhooks })
    }

    return {
      campaign: fullCampaign,
      linked_campaign: linkedCampaign,
      fields,
      computed_fields: computedFields,
      connections: {
        suppliers: mainConns.connections,
        buyers: buyerConns,
      },
      buyers_detail: buyersDetail,
      integrations,
      triggers,
    }
  }

  // ── Full export ──

  async exportAll(opts: ExportOptions = {}): Promise<FullExport> {
    const {
      campaigns: exportCampaigns = true,
      leads: exportLeads = false,
      clients: exportClients = true,
      accounting: exportAccounting = true,
      stats: exportStats = true,
      timezone = 'America/Los_Angeles',
      campaignIds,
    } = opts

    const now = new Date()
    const today = now.toISOString().split('T')[0]
    const monthStart = `${today.substring(0, 7)}-01`
    const startDate = opts.leadsStartDate ?? monthStart
    const endDate = opts.leadsEndDate ?? today

    const result: FullExport = {
      exported_at: now.toISOString(),
      campaigns: [],
      clients: [],
      accounting: [],
      stats: [],
      tags: [],
    }

    // Campaigns
    if (exportCampaigns) {
      this.log('=== Exporting campaigns ===')
      const allCampaigns = await this.listCampaigns()
      const toExport = campaignIds
        ? allCampaigns.filter(c => campaignIds.includes(c.id))
        : allCampaigns

      for (const campaign of toExport) {
        const exported = await this.exportCampaign(campaign)
        result.campaigns.push(exported)
      }
    }

    // Leads
    if (exportLeads) {
      this.log('=== Exporting leads ===')
      const campaigns = result.campaigns.length > 0
        ? result.campaigns.map(c => c.campaign)
        : await this.listCampaigns()

      const filteredCampaigns = campaignIds
        ? campaigns.filter(c => campaignIds.includes(c.id))
        : campaigns

      for (const campaign of filteredCampaigns) {
        this.log(`  Leads for: ${campaign.name} (${campaign.id})`)
        let count = 0
        const leads = await this.getLeads(campaign.id, startDate, endDate, timezone, (batch, total) => {
          count += batch.length
          this.log(`    Fetched ${count} / ${total} leads`)
        })
        // Callback for writing — caller handles file I/O
        opts.onLeadsBatch?.({
          campaignId: campaign.id,
          campaignName: campaign.name,
          leads,
        })
      }
    }

    // Clients
    if (exportClients) {
      this.log('=== Exporting clients ===')
      result.clients = await this.getClients()
      this.log(`  ${result.clients.length} clients`)
    }

    // Accounting
    if (exportAccounting) {
      this.log('=== Exporting accounting ===')
      result.accounting = await this.getInvoicing(startDate, endDate, timezone)
      this.log(`  ${result.accounting.length} invoice entries`)
    }

    // Stats
    if (exportStats) {
      this.log('=== Exporting stats ===')
      result.stats = await this.getStats(today, timezone)
      this.log(`  ${result.stats.length} campaign stats`)
    }

    // Tags
    result.tags = await this.getTags()

    return result
  }
}
