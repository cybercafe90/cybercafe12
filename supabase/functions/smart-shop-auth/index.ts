import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.57.0'
import { checkRateLimit, serviceClient } from '../_shared/auth.ts'
import { preflight, response } from '../_shared/http.ts'

const LOGIN_URL = 'https://babacybercafe.in/smart-shop-qr'
const USERNAME_RE = /^[a-z0-9_]{3,24}$/
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function normalizeUsername(value: unknown) {
  if (typeof value !== 'string') return null
  const username = value.trim().toLowerCase()
  return USERNAME_RE.test(username) ? username : null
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

  const plainText = `Welcome!\n\nGreetings from BABA'S CYBER CAFE.\n\nUsername: ${username}\nLogin URL: ${LOGIN_URL}\n\nThank you.`
  const html = `<div style="font-family:Arial,sans-serif;line-height:1.65;color:#172033"><p>Welcome!</p><p>Greetings from BABA'S CYBER CAFE.</p><p><strong>Username:</strong> ${escapeHtml(username)}<br><strong>Login URL:</strong> <a href="${LOGIN_URL}">${LOGIN_URL}</a></p><p>Thank you.</p></div>`
  try {
    const providerResponse = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, to: [email], subject: 'Welcome to Smart Shop QR', text: plainText, html }),
      signal: AbortSignal.timeout(12000),
    })
    if (!providerResponse.ok) throw new Error('Email provider rejected the welcome email.')
    await admin.from('smart_shop_usernames').update({
      welcome_email_status: 'sent', welcome_email_sent_at: new Date().toISOString(), updated_at: new Date().toISOString(),
    }).eq('user_id', userId)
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

    if (body.action === 'register_account') {
      const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
      const username = normalizeUsername(body.username)
      const password = typeof body.password === 'string' ? body.password : ''
      if (!username || !EMAIL_RE.test(email) || email.length > 254 || password.length < 8 || password.length > 256)
        return response(request, { error: 'Enter a valid email, username and password (minimum 8 characters).' }, 400)

      const [ipAllowed, usernameAllowed] = await Promise.all([
        checkRateLimit(admin, request, 'smart-shop-register-ip', 'all', 8, 60),
        checkRateLimit(admin, request, 'smart-shop-register-name', username, 3, 60),
      ])
      if (!ipAllowed || !usernameAllowed)
        return response(request, { error: 'Too many registration attempts. Please wait and try again.' }, 429)

      const { data: created, error: createError } = await admin.auth.admin.createUser({
        email, password, email_confirm: true,
        user_metadata: { smart_shop_username: username },
      })
      if (createError || !created.user) {
        return response(request, { error: 'This email or username may already be registered. Try signing in or use different details.' }, 409)
      }

      const { error: mappingError } = await admin.from('smart_shop_usernames').insert({
        username, user_id: created.user.id,
      })
      if (mappingError) {
        await admin.auth.admin.deleteUser(created.user.id)
        return response(request, { error: mappingError.code === '23505'
          ? 'This email or username may already be registered. Try signing in or use different details.'
          : 'Account setup could not be completed. Please try again.' }, mappingError.code === '23505' ? 409 : 503)
      }

      let welcomeEmailSent = false
      try { welcomeEmailSent = await sendWelcomeEmail(admin, created.user.id, email, username) } catch { welcomeEmailSent = false }
      return response(request, {
        registered: true,
        welcomeEmailSent,
        message: welcomeEmailSent
          ? 'Account created. Your username and login address have been emailed to you.'
          : 'Account created. Your welcome email could not be sent; you can still sign in with your username and password.',
      }, 201, { 'Cache-Control': 'no-store' })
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
      if (authUserError || !email) return response(request, { error: 'Invalid username or password.' }, 401)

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
