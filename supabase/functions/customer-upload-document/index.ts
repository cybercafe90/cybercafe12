import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.57.0'
import { checkRateLimit, serviceClient } from '../_shared/auth.ts'
import { isUuid, preflight, response } from '../_shared/http.ts'

const MAX_FILE_BYTES = 10 * 1024 * 1024
const ALLOWED_TYPES = new Map([
  ['application/pdf', 'pdf'],
  ['image/jpeg', 'jpg'],
  ['image/png', 'png'],
])

function hasValidSignature(bytes: Uint8Array, mimeType: string) {
  if (mimeType === 'application/pdf') return new TextDecoder().decode(bytes.slice(0, 5)) === '%PDF-'
  if (mimeType === 'image/jpeg') return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
  if (mimeType === 'image/png') return [137, 80, 78, 71, 13, 10, 26, 10].every((value, index) => bytes[index] === value)
  return false
}

Deno.serve(async (request) => {
  const early = preflight(request)
  if (early) return early

  try {
    const token = request.headers.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1]
    const anonKey = Deno.env.get('SUPABASE_ANON_KEY')
    const url = Deno.env.get('SUPABASE_URL')
    if (!token || !anonKey || !url) return response(request, { error: 'Verified customer sign-in required.' }, 401)

    const authClient = createClient(url, anonKey, {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { autoRefreshToken: false, persistSession: false },
    })
    const { data: { user }, error: authError } = await authClient.auth.getUser(token)
    if (authError || !user) return response(request, { error: 'Your customer session is invalid. Please sign in again.' }, 401, { 'Cache-Control': 'no-store' })

    const admin = serviceClient()
    if (!await checkRateLimit(admin, request, 'customer-document-upload', user.id, 10, 15)) {
      return response(request, { error: 'Too many uploads. Please wait 15 minutes and try again.' }, 429)
    }

    const form = await request.formData()
    const applicationId = form.get('applicationId')
    const file = form.get('file')
    if (!isUuid(applicationId)) return response(request, { error: 'Select a valid application before uploading.' }, 400)
    if (!(file instanceof File)) return response(request, { error: 'Choose a PDF, JPG or PNG document.' }, 400)
    const extension = ALLOWED_TYPES.get(file.type)
    if (!extension || file.size < 8 || file.size > MAX_FILE_BYTES) {
      return response(request, { error: 'Only PDF, JPG or PNG files up to 10 MB are accepted.' }, 413)
    }

    const { data: application, error: applicationError } = await admin
      .from('applications')
      .select('id, user_id, status')
      .eq('id', applicationId)
      .eq('user_id', user.id)
      .maybeSingle()
    if (applicationError) throw new Error('Application ownership could not be verified.')
    if (!application) return response(request, { error: 'This application does not belong to your customer account.' }, 404)
    if (['Approved', 'Completed', 'Rejected'].includes(application.status)) {
      return response(request, { error: 'Documents can no longer be added to this application. Contact the cafe if a correction is needed.' }, 409)
    }

    const bytes = new Uint8Array(await file.arrayBuffer())
    if (!hasValidSignature(bytes, file.type)) return response(request, { error: 'The file content does not match its selected file type.' }, 415)

    const safeName = file.name.split(/[\\/]/).pop()?.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 120) || `document.${extension}`
    const storagePath = `customers/${user.id}/${application.id}/${crypto.randomUUID()}.${extension}`
    const { error: storageError } = await admin.storage
      .from('application-documents')
      .upload(storagePath, new Blob([bytes], { type: file.type }), { contentType: file.type, upsert: false })
    if (storageError) throw new Error('The document could not be stored securely. Please try again.')

    const { data: document, error: recordError } = await admin
      .from('application_documents')
      .insert({
        application_id: application.id,
        file_name: safeName,
        storage_path: storagePath,
        mime_type: file.type,
        file_size_bytes: file.size,
        is_customer_visible: false,
        uploaded_by: user.id,
      })
      .select('id, file_name, created_at')
      .single()

    if (recordError || !document) {
      await admin.storage.from('application-documents').remove([storagePath])
      throw new Error('The document record could not be saved. The temporary file was removed.')
    }

    return response(request, {
      success: true,
      document: { id: document.id, name: document.file_name, submittedAt: document.created_at, reviewStatus: 'Pending review' },
    }, 201, { 'Cache-Control': 'no-store' })
  } catch (reason) {
    console.error('customer-upload-document failed:', reason instanceof Error ? reason.message : 'unknown error')
    return response(request, { error: reason instanceof Error ? reason.message : 'Document upload failed. Please try again.' }, 500, { 'Cache-Control': 'no-store' })
  }
})
