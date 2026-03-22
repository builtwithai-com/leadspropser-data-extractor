/**
 * Lead Prosper API Client
 * Authenticates via Laravel session and calls internal private-api endpoints.
 */

const BASE_URL = 'https://app.leadprosper.io'
const API_BASE = `${BASE_URL}/private-api`

interface CookieJar {
  cookies: Record<string, string>
  xsrfToken: string | null
}

export interface LeadProsperClientOptions {
  email: string
  password: string
  /** Rate limit delay between requests in ms (default: 300) */
  rateLimitMs?: number
  /** Log progress to console (default: true) */
  verbose?: boolean
}

export class LeadProsperClient {
  private email: string
  private password: string
  private jar: CookieJar = { cookies: {}, xsrfToken: null }
  private rateLimitMs: number
  private verbose: boolean
  private authenticated = false

  constructor(opts: LeadProsperClientOptions) {
    this.email = opts.email
    this.password = opts.password
    this.rateLimitMs = opts.rateLimitMs ?? 300
    this.verbose = opts.verbose ?? true
  }

  private log(msg: string) {
    if (this.verbose) console.log(msg)
  }

  private parseCookies(setCookieHeaders: string[]) {
    for (const header of setCookieHeaders) {
      const [pair] = header.split(';')
      const eqIdx = pair.indexOf('=')
      if (eqIdx === -1) continue
      const name = pair.substring(0, eqIdx).trim()
      const value = pair.substring(eqIdx + 1).trim()
      this.jar.cookies[name] = value
      if (name === 'XSRF-TOKEN') {
        this.jar.xsrfToken = decodeURIComponent(value)
      }
    }
  }

  private cookieString(): string {
    return Object.entries(this.jar.cookies)
      .map(([k, v]) => `${k}=${v}`)
      .join('; ')
  }

  private async rawFetch(url: string, opts: RequestInit = {}): Promise<Response> {
    const headers: Record<string, string> = {
      'Accept': 'application/json',
      'X-Requested-With': 'XMLHttpRequest',
      'Cookie': this.cookieString(),
      ...(opts.headers as Record<string, string> || {}),
    }
    if (this.jar.xsrfToken) {
      headers['X-XSRF-TOKEN'] = this.jar.xsrfToken
    }
    const res = await fetch(url, {
      ...opts,
      headers,
      redirect: 'manual',
    })
    const setCookies = res.headers.getSetCookie?.() ?? []
    this.parseCookies(setCookies)
    return res
  }

  async login(): Promise<void> {
    this.log('Logging in...')

    // Step 1: GET login page to get CSRF token
    const loginPage = await this.rawFetch(`${BASE_URL}/login`)
    // Consume the body
    await loginPage.text()

    if (!this.jar.xsrfToken) {
      throw new Error('Failed to get XSRF token from login page')
    }

    // Step 2: POST login
    const res = await this.rawFetch(`${BASE_URL}/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: this.email, password: this.password }),
    })

    const data = await res.json()
    if (data.errors || !data.next_url) {
      throw new Error(`Login failed: ${JSON.stringify(data.errors || data)}`)
    }

    this.authenticated = true
    this.log('Login successful.')
  }

  private async delay() {
    if (this.rateLimitMs > 0) {
      await new Promise(r => setTimeout(r, this.rateLimitMs))
    }
  }

  async api<T = any>(endpoint: string): Promise<T> {
    if (!this.authenticated) await this.login()
    await this.delay()
    const res = await this.rawFetch(`${API_BASE}/${endpoint}`)
    if (!res.ok) {
      const text = await res.text()
      throw new Error(`API error ${res.status} on ${endpoint}: ${text}`)
    }
    return res.json() as Promise<T>
  }

  async apiPost<T = any>(endpoint: string, body: unknown): Promise<T> {
    if (!this.authenticated) await this.login()
    await this.delay()
    const res = await this.rawFetch(`${API_BASE}/${endpoint}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
    if (!res.ok) {
      const text = await res.text()
      throw new Error(`API error ${res.status} on POST ${endpoint}: ${text}`)
    }
    return res.json() as Promise<T>
  }
}
