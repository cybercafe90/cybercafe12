import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.57.0'
import { checkRateLimit, serviceClient } from '../_shared/auth.ts'
import { preflight, response } from '../_shared/http.ts'

const LOGIN_URL = 'https://babacybercafe.in/smart-shop-qr'
const USERNAME_RE = /^[a-z0-9_]{3,24}$/

function normalizeUsername(value: unknown) {
  if (typeof value !== 'string') return null
  const username = value.trim().toLowerCase()
  return USERNAME_RE.test(username) ? username : null
}

async function currentUser(request: Request) {
  const token = request.headers.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1]
  const url = Deno.env.get('SUPABASE_URL')
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
  if (!token || !url || !anonKey) return null
  const client = createClient(url, anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { autoRefreshToken: false, persistSession: false },
  })
  const { data, error } = await client.auth.getUser(token)
  return error ? null : data.user
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character]!)
}

async function sendWelcomeEmail(admin: ReturnType<typeof serviceClient>, userId: string, email: string, username: string) {
  const { data: row, error: readError } = await admin.from('smart_shop_usernames')
    .select('welcome_email_status').eq('user_id', userId).maybeSingle()
  if (readError) throw new Error('Welcome email status could not be checked.')
  if (!row || row.welcome_email_status === 'sent' || row.welcome_email_status === 'sending') return false

  const { data: claimed, error: claimError } = await admin.from('smart_shop_usernames')
    .update({ welcome_email_status: 'sending', updated_at: new Date().toISOString() })
    .eq('user_id', userId).in('welcome_email_status', ['pending', 'failed'])
    .select('username').maybeSingle()
  if (claimError) throw new Error('Welcome email could not be queued.')
  if (!claimed) return false

  const apiKey = Deno.env.get('RESEND_API_KEY')
  const from = Deno.env.get('EMAIL_FROM')
  if (!apiKey || !from) {
    await admin.from('smart_shop_usernames').update({ welcome_email_status: 'failed', updated_at: new Date().toISOString() }).eq('user_id', userId)
    return false
  }

  try {
    const { data: linkData, error: linkError } = await admin.auth.admin.generateLink({
      type: 'recovery',
      email,
      options: { redirectTo: LOGIN_URL },
    })
    const setupUrl = linkData?.properties?.action_link
    if (linkError || !setupUrl) throw new Error('Secure password link could not be generated.')

    const plainText = `Welcome!\n\nGreetings from BABA'S CYBER CAFE.\n\nUsername: ${username}\nPassword: Set or reset your password securely: ${setupUrl}\nLogin URL: ${LOGIN_URL}\n\nThank you.`
    const html = `<div style="font-family:Arial,sans-serif;line-height:1.65;color:#172033"><p>Welcome!</p><p>Greetings from BABA'S CYBER CAFE.</p><p><strong>Username:</strong> ${escapeHtml(username)}<br><strong>Password:</strong> <a href="${escapeHtml(setupUrl)}">Set or reset your password securely</a><br><strong>Login URL:</strong> <a href="${LOGIN_URL}">${LOGIN_URL}</a></p><p>Thank you.</p></div>`
    const providerResponse = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to: [email], subject: 'Welcome to Smart Shop QR', text: plainText, html }),
      signal: AbortSignal.timeout(12000),
    })
    if (!providerResponse.ok) throw new Error('Email provider rejected the welcome email.')
    const { error: updateError } = await admin.from('smart_shop_usernames').update({
      welcome_email_status: 'sent', welcome_email_sent_at: new Date().toISOString(), updated_at: new Date().toISOString(),
    }).eq('user_id', userId)
    if (updateError) throw new Error('Welcome email status could not be saved.')
    return true
  } catch {
    await admin.from('smart_shop_usernames').update({
      welcome_email_status: 'failed', updated_at: new Date().toISOString(),
    }).eq('user_id', userId)
    return false
  }
}

Deno.serve(async (request) => {
  const early = preflight(request)
  if (early) return early
  if (request.headers.get('content-length') && Number(request.headers.get('content-length')) > 5000)
    return response(request, { error: 'Request is too large.' }, 413)

  try {
    const raw = await request.text()
    if (raw.length > 5000) return response(request, { error: 'Request is too large.' }, 413)
    const body = JSON.parse(raw)
    if (!body || typeof body !== 'object') return response(request, { error: 'Invalid request.' }, 400)
    const admin = serviceClient()

    if (body.action === 'claim_username') {
      const user = await currentUser(request)
      if (!user?.id || !user.email || !user.email_confirmed_at)
        return response(request, { error: 'Please verify your email address before completing account setup.' }, 401)
      const requestedUsername = normalizeUsername(body.username)
      const username = requestedUsername ?? normalizeUsername(user.user_metadata?.smart_shop_username)
      if (!username) return response(request, { error: 'Choose a valid username to finish account setup.' }, 400)

      const [ipAllowed, userAllowed] = await Promise.all([
        checkRateLimit(admin, request, 'smart-shop-claim-ip', 'all', 8, 60),
        checkRateLimit(admin, request, 'smart-shop-claim-user', user.id, 3, 60),
      ])
      if (!ipAllowed || !userAllowed)
        return response(request, { error: 'Too many account setup attempts. Please wait and try again.' }, 429)

      const { data: existing, error: existingError } = await admin.from('smart_shop_usernames')
        .select('username').eq('user_id', user.id).maybeSingle()
      if (existingError) throw new Error('Username status could not be checked.')
      if (existing && existing.username !== username)
        return response(request, { error: 'A different username is already assigned to this account. Contact support.' }, 409)

      if (!existing) {
        const { error: insertError } = await admin.from('smart_shop_usernames').insert({ username, user_id: user.id })
        if (insertError?.code === '23505')
          return response(request, { error: 'That username is already taken. Sign in with your email and choose a different username through support.' }, 409)
        if (insertError) throw new Error('Username could not be saved. Please retry.')
      }

      if (requestedUsername && user.user_metadata?.smart_shop_username !== requestedUsername) {
        const { error: metadataError } = await admin.auth.admin.updateUserById(user.id, {
          user_metadata: { ...user.user_metadata, smart_shop_username: requestedUsername },
        })
        if (metadataError) throw new Error('Username could not be saved to the account.')
      }

      let welcomeEmailSent = false
      try { welcomeEmailSent = await sendWelcomeEmail(admin, user.id, user.email, username) } catch { welcomeEmailSent = false }
      return response(request, {
        registered: true,
        welcomeEmailSent,
        message: welcomeEmailSent
          ? 'Your username and login address have been emailed to you.'
          : 'Your account is ready. The welcome email could not be sent; you can still continue.',
      }, 200, { 'Cache-Control': 'no-store' })
    }

    if (body.action === 'login') {
      const username = normalizeUsername(body.username)
      const password = typeof body.password === 'string' ? body.password : ''
      if (!username || password.length < 8 || password.length > 256)
        return response(request, { error: 'Invalid username or password.' }, 400)
      const [ipAllowed, userAllowed] = await Promise.all([
        checkRateLimit(admin, request, 'smart-shop-login-ip', 'all', 12, 15),
        checkRateLimit(admin, request, 'smart-shop-login-name', username, 6, 15),
      ])
      if (!ipAllowed || !userAllowed)
        return response(request, { error: 'Too many sign-in attempts. Please wait and try again.' }, 429)

      const { data: mapping, error: mappingError } = await admin.from('smart_shop_usernames')
        .select('user_id').eq('username', username).maybeSingle()
      if (mappingError || !mapping) return response(request, { error: 'Invalid username or password.' }, 401)
      const { data: authUser, error: authUserError } = await admin.auth.admin.getUserById(mapping.user_id)
      const email = authUser?.user?.email
      if (authUserError || !email || !authUser.user?.email_confirmed_at)
        return response(request, { error: 'Invalid username or password.' }, 401)

      const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
      const url = Deno.env.get('SUPABASE_URL')
      if (!anonKey || !url) throw new Error('Authentication service is not configured.')
      const authClient = createClient(url, anonKey, { auth: { autoRefreshToken: false, persistSession: false } })
      const { data, error } = await authClient.auth.signInWithPassword({ email, password })
      if (error || !data.session) return response(request, { error: 'Invalid username or password.' }, 401)
      return response(request, { session: data.session }, 200, { 'Cache-Control': 'no-store' })
    }

    return response(request, { error: 'Unsupported account action.' }, 400)
  } catch {
    return response(request, { error: 'Smart Shop account service is temporarily unavailable.' }, 503, { 'Cache-Control': 'no-store' })
  }
})
