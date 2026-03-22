/** Lead Prosper data types — derived from private-api responses. */

export interface LPClient {
  id: number
  company: string
  email: string | null
  first_name: string
  last_name: string
  phone: string | null
  created_at: string
  updated_at: string
  deleted_at: string | null
  supplier_portal_status: number
  campaigns_count: number
  full_name: string
}

export interface LPCampaign {
  id: number
  client_id: number
  name: string
  api_specs_name: string | null
  nickname: string | null
  multi: number
  linked_id: number | null
  type: number
  tree_type: number
  buyers_limit: number | null
  vertical_id: number | null
  favorite: number
  buy_price: string
  sell_price: string
  paused: number
  settings: Record<string, any>
  remote_settings: Record<string, any> | null
  cap: any
  budget_cap: any
  ping_cap: any
  created_at: string
  updated_at: string
  deleted_at: string | null
  connections_count: number
  buyers_count: number
  suppliers_count: number
  type_text: string
  ingestion_hash: string
  custom_domain: string
  client: LPClient
  linked_campaign: LPCampaign | null
}

export interface LPField {
  id: number
  campaign_id: number
  name: string
  type: string
  description: string | null
  format: string | null
  position: number
  required: number
  system: number
  status: number
  flags: Record<string, any>
  validation: Record<string, any> | null
}

export interface LPConnection {
  id: number
  campaign_id: number
  client_id: number
  position: number
  weight: number
  name: string | null
  nickname: string | null
  remote_settings: {
    type?: string
    url?: string
    verb?: string
    payload_type?: string
    payload?: string
    http_timeout?: number
    response_type?: string
    responses?: Record<string, any>
    custom_headers?: Array<{ header: string; value: string }>
    rules?: any[]
    ping?: Record<string, any>
    post?: Record<string, any>
    [key: string]: any
  } | null
  cap: any
  budget_cap: any
  ping_cap: any
  daily_cap: number
  buy_price: string
  sell_price: string
  paused: number
  paused_owner: number
  paused_client: number
  paused_system: number
  bid_settings: any
  created_at: string
  updated_at: string
  deleted_at: string | null
  setup_complete: boolean
  dynamic_price: any
  ingestion_hash: string
  campaign?: LPCampaign
  client: LPClient
}

export interface LPFilter {
  id: number
  campaign_id: number
  connection_id: number
  type: string
  action: number
  condition: number
  field_id: number | null
  computed_field_id: number | null
  status: number
  config: Record<string, any>
}

export interface LPLead {
  _id: string
  _user_id: number
  _campaign_id: number
  _status: number
  _status_text: string
  _error_code: string | null
  _error_message: string | null
  test: number
  request_uuid: string
  request_date: string
  fields: Record<string, string>
  computed_fields: Record<string, any>
  sell_price: string
  buy_price: string
  return: number
  return_reason: string | null
  supplier: Record<string, any>
  buyers: Array<Record<string, any>>
  tags: any[]
}

export interface LPInvoiceItem {
  campaign_id: number
  connection_id: number
  campaign_name: string
  connection_name: string
  leads: number
  total: number
}

export interface LPInvoice {
  id: number
  company: string
  email: string | null
  first_name: string
  last_name: string
  owed: { total: number; items: LPInvoiceItem[] }
  due: { total: number; items: LPInvoiceItem[] }
}

export interface LPStatsSnapshot {
  campaign_id: number
  name: string
  type: number
  [key: string]: any
}

// Export shapes
export interface CampaignExport {
  campaign: LPCampaign
  linked_campaign: LPCampaign | null
  fields: LPField[]
  computed_fields: any[]
  connections: {
    suppliers: LPConnection[]
    buyers: LPConnection[]
  }
  buyers_detail: Array<{
    connection: LPConnection
    filters: LPFilter[]
    static_fields: any[]
    webhooks: any[]
  }>
  integrations: any[]
  triggers: any[]
}

export interface FullExport {
  exported_at: string
  campaigns: CampaignExport[]
  clients: LPClient[]
  accounting: LPInvoice[]
  stats: LPStatsSnapshot[]
  tags: any[]
}
