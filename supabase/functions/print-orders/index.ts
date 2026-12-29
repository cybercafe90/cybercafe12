import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.57.0'
import { PDFDocument } from 'https://esm.sh/pdf-lib@1.17.1'

function serviceClient() {
  const url = Deno.env.get('SUPABASE_URL'), key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!url || !key) throw new Error('Backend is not configured.')
  return createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } })
}
function normalizeMobile(value: unknown) {
  if (typeof value !== 'string') return null
  const raw = value.trim(); let digits = raw.replace(/\D/g, '')
  if (digits.length === 10) digits = '91' + digits
  else if (digits.length === 11 && digits.startsWith('0')) digits = '91' + digits.slice(1)
  if (digits.length === 12 && digits.startsWith('91')) return '+' + digits
  if (raw.startsWith('+') && digits.length >= 8 && digits.length <= 15) return '+' + digits
  return null
}
function cors(request: Request): Record<string, string> {
  const origin = request.headers.get('origin') || ''
  const allowed = ['https://babacybercafe.in','https://www.babacybercafe.in']
  let ok = allowed.includes(origin)
  try { const u = new URL(origin); ok ||= u.protocol === 'https:' && (u.hostname === 'babacybercafe.pages.dev' || u.hostname.endsWith('.babacybercafe.pages.dev')) } catch { /* Invalid URL: keep the origin disallowed. */ }
  return { 'Access-Control-Allow-Origin': ok ? origin : 'https://babacybercafe.in', 'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Vary': 'Origin' }
}
function response(request: Request, body: unknown, status=200, extra: Record<string,string>={}) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors(request), 'Content-Type':'application/json; charset=utf-8', ...extra } })
}
function preflight(request: Request) {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: cors(request) })
  const origin = request.headers.get('origin') || ''
  if (origin && cors(request)['Access-Control-Allow-Origin'] !== origin) return response(request,{error:'Origin not allowed.'},403)
  if (request.method !== 'POST') return response(request,{error:'Method not allowed.'},405)
  return null
}
async function checkRateLimit(admin: ReturnType<typeof serviceClient>, request: Request, purpose: string, identifier: string, limit: number, windowMinutes: number) {
  const secret = Deno.env.get('TRACK_RATE_SECRET')
  if (!secret) throw new Error('Rate-limit service is not configured.')
  const ip = request.headers.get('cf-connecting-ip') ?? request.headers.get('x-real-ip') ?? 'unknown'
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${secret}:${purpose}:${ip}:${identifier}`))
  const scopeHash = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2,'0')).join('')
  const ms = windowMinutes * 60000
  const windowStart = new Date(Math.floor(Date.now()/ms)*ms).toISOString()
  const { data, error } = await admin.rpc('consume_rate_limit', { p_scope_hash: scopeHash, p_window_start: windowStart, p_limit: limit })
  if (error) throw new Error('Rate-limit storage is unavailable.')
  return data === true
}

function price(d: Record<string, unknown>) {
  const kind = d.kind
  const copies = Number(d.copies)
  if (!Number.isInteger(copies) || copies < 1 || copies > 100) throw new Error('Copies must be between 1 and 100.')
  if (kind === 'document' || kind === 'resume') {
    const pages = Number(d.selectedPageCount)
    const pageCount = Number(d.pageCount)
    if (!Number.isInteger(pages) || pages < 1 || pages > 1000 || !Number.isInteger(pageCount) || pageCount < pages || pageCount > 1000) throw new Error('Enter a valid PDF page count and selected page count.')
    const colour = d.colour === 'colour'
    const duplex = d.sides === 'manual-duplex'
    const rate = duplex ? (colour ? 15 : 9) : (colour ? 9 : 5)
    return Math.round(Math.ceil(pages / (duplex ? 2 : 1)) * rate * copies)
  }
  if (kind === 'id') return 10 * copies
  if (kind === 'photo') {
    const count = Number(d.photoCount), width = Number(d.photoWidth), height = Number(d.photoHeight)
    const base = count === 6 ? 30 : count === 8 ? 40 : count === 12 ? 60 : 0
    if (!base || !Number.isFinite(width) || !Number.isFinite(height) || width < 15 || width > 80 || height < 15 || height > 100) throw new Error('Select a valid photo quantity and size.')
    return Math.ceil((base * width * height / (35 * 45)) / 5) * 5
  }
  throw new Error('Select a supported print service.')
}
Deno.serve(async (request) => {
  const early = preflight(request)
  if (early) return early
  try {
    const raw = await request.text()
    if (raw.length > 12000) return response(request, { error: 'Request is too large.' }, 413)
    const body = JSON.parse(raw)
    const action = typeof body.action === 'string' ? body.action : ''
    const admin = serviceClient()
    if (action === 'create_job' || action === 'create_order' || action === 'verify_payment') {
      return response(request, { error: 'The legacy single-shop customer print checkout is retired. Customer printing is now available through each shop QR link and is paid at the counter.' }, 410, { 'Cache-Control': 'no-store' })
    }
    if (action === 'track') {
      const mobile = normalizeMobile(body.mobile)
      const jobNumber = validJob(body.jobNumber) ? body.jobNumber.trim().toUpperCase() : ''
      if (!mobile || !jobNumber) return response(request, { error: 'Check the print job reference and mobile number.' }, 404, { 'Cache-Control': 'no-store' })
      const [ipOk, jobOk] = await Promise.all([
        checkRateLimit(admin, request, 'print-track-ip', 'all', 30, 15),
        checkRateLimit(admin, request, 'print-track-job', jobNumber, 30, 15),
      ])
      if (!ipOk || !jobOk) return response(request, { error: 'Too many attempts. Please wait and try again.' }, 429)
      const { data: job, error } = await admin.from('print_jobs').select('job_number,customer_name,customer_mobile,file_name,payment_amount,payment_status,status').eq('job_number', jobNumber).eq('customer_mobile', mobile).maybeSingle()
      if (error || !job) return response(request, { error: 'We could not find that print request.' }, 404, { 'Cache-Control': 'no-store' })
      return response(request, { job: { jobNumber: job.job_number, customerName: job.customer_name, fileName: job.file_name, amount: job.payment_amount, paymentStatus: job.payment_status, status: job.status } }, 200, { 'Cache-Control': 'no-store' })
    }
    return response(request, { error: 'Unsupported print action.' }, 400)
  } catch (error) {
    console.error('print-orders failed:', error instanceof Error ? error.message.slice(0, 160) : 'unknown')
    return response(request, { error: error instanceof Error ? error.message : 'Print service is temporarily unavailable.' }, 503, { 'Cache-Control': 'no-store' })
  }
})
