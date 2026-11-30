import { serviceClient, verifyOwner } from '../_shared/auth.ts'
import { preflight, response } from '../_shared/http.ts'

const documentStatus = 'Documents Required'

Deno.serve(async (request) => {
  const early = preflight(request)
  if (early) return early
  try {
    const admin = serviceClient()
    await verifyOwner(request, admin)
    const raw = await request.text()
    if (raw.length > 3000) return response(request, { error: 'Request is too large.' }, 413)
    const body = JSON.parse(raw)
    const page = Number.isInteger(body.page) ? Math.min(Math.max(body.page, 1), 10000) : 1
    const pageSize = 25
    const status = typeof body.status === 'string' ? body.status : 'all'
    const validStatuses = ['Application Received', 'Under Review', 'Documents Required', 'Processing', 'Submitted to Department', 'Approved', 'Rejected', 'Completed']
    if (status !== 'all' && !validStatuses.includes(status)) return response(request, { error: 'Invalid status filter.' }, 400)
    const term = typeof body.search === 'string' ? body.search.trim().replace(/[^a-zA-Z0-9 +().-]/g, '').slice(0, 60) : ''
    let query = admin.from('applications').select('id, tracking_id, full_name, mobile, email, category_slug, service_name, status, created_at', { count: 'exact' }).order('created_at', { ascending: false })
    if (status !== 'all') query = query.eq('status', status)
    if (term) {
      const safe = term.replace(/[(),]/g, ' ').trim()
      if (safe) query = query.or(`full_name.ilike.%${safe}%,mobile.ilike.%${safe}%,tracking_id.ilike.%${safe}%`)
    }
    const [applications, total, pending, completed, documents] = await Promise.all([
      query.range((page - 1) * pageSize, page * pageSize - 1),
      admin.from('applications').select('id', { count: 'exact', head: true }),
      admin.from('applications').select('id', { count: 'exact', head: true }).not('status', 'in', '("Completed","Rejected")'),
      admin.from('applications').select('id', { count: 'exact', head: true }).eq('status', 'Completed'),
      admin.from('applications').select('id', { count: 'exact', head: true }).eq('status', documentStatus),
    ])
    if (applications.error || total.error || pending.error || completed.error || documents.error) throw new Error('Overview could not be loaded.')
    const applicationItems = applications.data ?? []
    const applicationIds = applicationItems.map((item) => item.id)
    const { data: documentRows, error: documentError } = applicationIds.length
      ? await admin.from('application_documents')
        .select('id, application_id, file_name, storage_path, mime_type, file_size_bytes, is_customer_visible, created_at')
        .in('application_id', applicationIds)
        .order('created_at', { ascending: false })
        .limit(200)
      : { data: [], error: null }
    if (documentError) throw new Error('Application documents could not be loaded.')
    const signedDocuments = await Promise.all((documentRows ?? []).map(async (document) => {
      const { data: signed } = await admin.storage.from('application-documents')
        .createSignedUrl(document.storage_path, 300, { download: document.file_name })
      return signed?.signedUrl ? {
        id: document.id,
        application_id: document.application_id,
        file_name: document.file_name,
        url: signed.signedUrl,
        mime_type: document.mime_type,
        file_size_bytes: document.file_size_bytes,
        is_customer_visible: document.is_customer_visible,
        source: document.storage_path.startsWith('customers/') ? 'Customer upload' : 'Owner upload',
        created_at: document.created_at,
      } : null
    }))
    const documentsByApplication = new Map<string, NonNullable<(typeof signedDocuments)[number]>[]>()
    for (const document of signedDocuments) {
      if (!document) continue
      const current = documentsByApplication.get(document.application_id) ?? []
      current.push(document)
      documentsByApplication.set(document.application_id, current)
    }
    const items = applicationItems.map((application) => ({
      ...application,
      documents: documentsByApplication.get(application.id) ?? [],
    }))
    return response(request, {
      items,
      count: applications.count ?? 0,
      page,
      pageSize,
      stats: { total: total.count ?? 0, pending: pending.count ?? 0, completed: completed.count ?? 0, documentsRequired: documents.count ?? 0 },
    }, 200, { 'Cache-Control': 'no-store' })
  } catch (reason) {
    const message = reason instanceof Error ? reason.message : ''
    const status = message.includes('Unauthorized') || message.includes('Verified owner') ? 401 : message.includes('Owner authorization') ? 403 : 500
    console.error('admin-overview failed:', status, message.slice(0, 120))
    return response(request, { error: status === 401 ? 'Verified owner sign-in required.' : status === 403 ? 'Owner authorization required.' : 'Admin overview could not be loaded.' }, status)
  }
})
