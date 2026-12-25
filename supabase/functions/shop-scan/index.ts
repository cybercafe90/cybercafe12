import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.57.0'

const encoder = new TextEncoder()
const allowedOrigins = new Set([
  'https://babacybercafe.in',
  'https://www.babacybercafe.in',
  ...(Deno.env.get('SHOP_PUBLIC_ORIGINS') ?? '').split(',').map((value) => value.trim()).filter(Boolean),
])

function isAllowedOrigin(origin: string) {
  if (allowedOrigins.has(origin)) return true
  try {
    const url = new URL(origin)
    return url.protocol === 'https:' && url.hostname.endsWith('.babacybercafe.pages.dev')
  } catch {
    return false
  }
}

function corsHeaders(origin: string) {
  const allowed = isAllowedOrigin(origin)
  return {
    'Access-Control-Allow-Origin': allowed ? origin : 'https://babacybercafe.in',
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  }
}

function json(request: Request, body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: corsHeaders(request.headers.get('origin') ?? ''),
  })
}

function indiaDay() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date())
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]))
  return `${values.year}-${values.month}-${values.day}`
}

async function hmacHex(secret: string, value: string) {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  )
  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(value))
  return [...new Uint8Array(signature)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

function getClientIp(request: Request) {
  // Prefer proxy-supplied client IP headers; never trust the client-controlled
  // left-most x-forwarded-for value as the primary visitor identifier.
  const ip = request.headers.get('cf-connecting-ip')?.trim()
    || request.headers.get('x-real-ip')?.trim()
    || ''
  if (!ip || ip.length > 64 || /[^0-9a-fA-F:.]/.test(ip)) return null
  return ip
}

function getServiceClient() {
  const url = Deno.env.get('SUPABASE_URL')
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!url || !key) throw new Error('Analytics backend is not configured.')
  return createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  })
}

Deno.serve(async (request) => {
  const origin = request.headers.get('origin') ?? ''
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders(origin) })
  if (request.method !== 'POST') return json(request, { error: 'Method not allowed.' }, 405)
  if (origin && !isAllowedOrigin(origin)) return json(request, { error: 'Origin is not allowed.' }, 403)

  try {
    const raw = await request.text()
    if (raw.length > 2048) return json(request, { error: 'Request is too large.' }, 413)
    const payload = JSON.parse(raw)
    const slug = typeof payload.slug === 'string' ? payload.slug.trim() : ''
    const source = ['qr', 'direct', 'social', 'other'].includes(payload.source) ? payload.source : 'other'
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || slug.length > 70) {
      return json(request, { error: 'Invalid shop link.' }, 400)
    }

    const ip = getClientIp(request)
    const secret = Deno.env.get('SHOP_ANALYTICS_HMAC_SECRET')
    if (!ip || !secret || secret.length < 32) {
      // Fail closed for analytics: never store an unkeyed or raw visitor identifier.
      return json(request, { tracked: false }, 202)
    }

    const day = indiaDay()
    const visitorHash = await hmacHex(secret, `${day}:${ip}`)
    const admin = getServiceClient()
    const { data: shop, error: lookupError } = await admin
      .from('shop_profiles')
      .select('id')
      .eq('slug', slug)
      .eq('status', 'active')
      .eq('is_published', true)
      .maybeSingle()
    if (lookupError) throw lookupError
    if (!shop) return json(request, { tracked: false }, 202)

    const { error: insertError } = await admin
      .from('shop_scan_events')
      .upsert(
        { shop_id: shop.id, visit_day: day, visitor_hash: visitorHash, source },
        { onConflict: 'shop_id,visit_day,visitor_hash', ignoreDuplicates: true },
      )
    if (insertError) throw insertError
    return json(request, { tracked: true }, 202)
  } catch (error) {
    console.error('shop-scan failed', error)
    return json(request, { tracked: false }, 202)
  }
})
