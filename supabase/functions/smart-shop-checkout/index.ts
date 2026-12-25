import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.57.0'
import { checkRateLimit, serviceClient } from '../_shared/auth.ts'
import { preflight, response } from '../_shared/http.ts'

async function razorpayRequest(path: string, method: string, body?: unknown) {
  const keyId = Deno.env.get('RAZORPAY_KEY_ID')
  const keySecret = Deno.env.get('RAZORPAY_KEY_SECRET')
  if (!keyId || !keySecret) throw new Error('Razorpay credentials are not configured.')
  const result = await fetch(`https://api.razorpay.com/v1${path}`, {
    method,
    headers: { Authorization: `Basic ${btoa(`${keyId}:${keySecret}`)}`, 'Content-Type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(15000),
  })
  const payload = await result.json().catch(() => ({}))
  if (!result.ok) {
    console.error('Smart Shop Razorpay error:', result.status)
    throw new Error('Razorpay could not create this payment order.')
  }
  return payload
}

Deno.serve(async (request) => {
  const early = preflight(request)
  if (early) return early
  if (request.method !== 'POST') return response(request, { error: 'Method not allowed.' }, 405)
  try {
    const raw = await request.text()
    if (raw.length > 3000) return response(request, { error: 'Request is too large.' }, 413)
    const body = JSON.parse(raw)
    if (body.action !== 'create_order') return response(request, { error: 'Unsupported action.' }, 400)

    const token = request.headers.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1]
    const url = Deno.env.get('SUPABASE_URL')
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
    if (!token || !url || !anonKey) return response(request, { error: 'Please sign in to continue.' }, 401)

    const userClient = createClient(url, anonKey, {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { autoRefreshToken: false, persistSession: false },
    })
    const { data: { user }, error: authError } = await userClient.auth.getUser(token)
    if (authError || !user) return response(request, { error: 'Your sign-in session is invalid. Please sign in again.' }, 401)

    const admin = serviceClient()
    const [ipAllowed, userAllowed] = await Promise.all([
      checkRateLimit(admin, request, 'smart-shop-payment-ip', 'all', 20, 15),
      checkRateLimit(admin, request, 'smart-shop-payment-user', user.id, 5, 15),
    ])
    if (!ipAllowed || !userAllowed) return response(request, { error: 'Too many payment attempts. Please wait and try again.' }, 429)

    const shopId = typeof body.shopId === 'string' ? body.shopId : ''
    const purchaseType = body.purchaseType === 'service_addon' ? 'service_addon' : body.purchaseType === 'plan' ? 'plan' : ''
    const planCode = purchaseType === 'service_addon' ? 'service_monthly' : typeof body.planCode === 'string' ? body.planCode : ''
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(shopId) || !purchaseType) return response(request, { error: 'Invalid shop or purchase selection.' }, 400)

    const { data: shop, error: shopError } = await admin.from('shop_profiles')
      .select('id, owner_id, shop_name, phone, plan_code, plan_expires_at, status').eq('id', shopId).eq('owner_id', user.id).maybeSingle()
    if (shopError || !shop) return response(request, { error: 'Shop ownership could not be verified.' }, 404)
    if (purchaseType === 'plan' && shop.plan_code !== 'free' &&
        shop.plan_expires_at && new Date(shop.plan_expires_at).getTime() > Date.now() &&
        shop.plan_code !== planCode) {
      return response(request, { error: 'Your current annual plan is still active. You can renew it now or change plans after it expires.' }, 409)
    }

    if (purchaseType === 'service_addon') {
      const { data: activeSubscription, error: subscriptionError } = await admin.from('shop_subscriptions')
        .select('id')
        .eq('shop_id', shopId)
        .eq('plan_code', shop.plan_code)
        .eq('status', 'active')
        .lte('starts_at', new Date().toISOString())
        .gt('ends_at', new Date().toISOString())
        .limit(1)
        .maybeSingle()
      if (subscriptionError) throw new Error('Annual plan status could not be verified safely.')
      if (!activeSubscription || !shop.plan_expires_at || new Date(shop.plan_expires_at).getTime() <= Date.now()) {
        return response(request, { error: 'Activate an annual shop plan before purchasing monthly servicing.' }, 409)
      }
    }

    const { data: plan, error: planError } = await admin.from('shop_plans')
      .select('code, name, price_paise, duration_days').eq('code', planCode).eq('is_active', true).maybeSingle()
    if (planError || !plan || plan.price_paise <= 0 || !plan.duration_days) return response(request, { error: 'This plan is not currently available.' }, 409)
    if ((purchaseType === 'service_addon' && planCode !== 'service_monthly') || (purchaseType === 'plan' && planCode === 'service_monthly')) {
      return response(request, { error: 'Invalid purchase type.' }, 400)
    }

    const { data: priorOrders, error: priorError } = await admin.from('shop_payment_orders')
      .select('provider_order_id, amount_paise, currency')
      .eq('shop_id', shopId).eq('owner_id', user.id).eq('purchase_type', purchaseType)
      .eq('plan_code', planCode).eq('status', 'pending')
      .order('created_at', { ascending: false }).limit(10)
    if (priorError) throw new Error('Existing payment status could not be checked safely.')

    let reusableOrder: Record<string, unknown> | null = null
    for (const prior of priorOrders ?? []) {
      const existing = await razorpayRequest(`/orders/${encodeURIComponent(prior.provider_order_id)}`, 'GET')
      if (Number(existing.amount) !== plan.price_paise || existing.currency !== 'INR') continue
      if (existing.status === 'paid') {
        reusableOrder = { ...existing, alreadyPaid: true }
        break
      }
      if (!reusableOrder && (existing.status === 'created' || existing.status === 'attempted')) {
        reusableOrder = { ...existing, alreadyPaid: false }
      }
    }
    if (reusableOrder) {
      return response(request, {
        orderId: reusableOrder.id, amount: reusableOrder.amount, currency: reusableOrder.currency,
        keyId: Deno.env.get('RAZORPAY_KEY_ID'), planName: plan.name,
        alreadyPaid: reusableOrder.alreadyPaid === true,
      }, 200, { 'Cache-Control': 'no-store' })
    }

    const receipt = `SHOP-${crypto.randomUUID().replace(/-/g, '').slice(0, 24)}`
    const order = await razorpayRequest('/orders', 'POST', {
      amount: plan.price_paise, currency: 'INR', receipt,
      notes: { product: 'BABA_SMART_SHOP_QR', shop_id: shop.id, owner_id: user.id, purchase_type: purchaseType, plan_code: planCode },
    })
    if (typeof order.id !== 'string' || Number(order.amount) !== plan.price_paise || order.currency !== 'INR') {
      throw new Error('Razorpay returned an invalid order.')
    }

    const { error: insertError } = await admin.from('shop_payment_orders').insert({
      owner_id: user.id, shop_id: shop.id, purchase_type: purchaseType, plan_code: planCode,
      amount_paise: plan.price_paise, currency: 'INR', provider: 'razorpay',
      provider_order_id: order.id, status: 'pending',
    })
    if (insertError) throw new Error('The secure payment order could not be saved. Please contact support before retrying.')

    return response(request, {
      orderId: order.id, amount: order.amount, currency: order.currency,
      keyId: Deno.env.get('RAZORPAY_KEY_ID'), planName: plan.name,
      shopName: shop.shop_name, contact: shop.phone,
    }, 200, { 'Cache-Control': 'no-store' })
  } catch (error) {
    console.error('smart-shop-checkout failed:', error instanceof Error ? error.message.slice(0, 160) : 'unknown error')
    return response(request, { error: 'Smart Shop payment is temporarily unavailable. Please try again or contact support.' }, 503, { 'Cache-Control': 'no-store' })
  }
})
