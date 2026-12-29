import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.57.0'
import { preflight, response, isUuid } from '../_shared/http.ts'
import { serviceClient } from '../_shared/auth.ts'

Deno.serve(async req=>{
 const early=preflight(req);if(early)return early
 try{
  const token=req.headers.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1]
  if(!token)return response(req,{error:'Shop owner sign-in required.'},401)
  const url=Deno.env.get('SUPABASE_URL'),anon=Deno.env.get('SUPABASE_ANON_KEY')
  if(!url||!anon)throw new Error('Authentication is not configured.')
  const auth=createClient(url,anon,{global:{headers:{Authorization:'Bearer '+token}},auth:{autoRefreshToken:false,persistSession:false}})
  const {data:{user},error:authError}=await auth.auth.getUser(token)
  if(authError||!user)return response(req,{error:'Invalid session.'},401)
  const body=await req.json(),jobId=body.jobId,action=body.action
  if(!isUuid(jobId)||!['complete','reject'].includes(action))return response(req,{error:'Invalid print action.'},400)
  const db=serviceClient()
  const {data:job,error:jobError}=await db.from('print_shop_jobs').select('id,shop_id,file_path,status,file_deleted_at').eq('id',jobId).maybeSingle()
  if(jobError||!job)return response(req,{error:'Print job not found.'},404)
  const {data:shop}=await db.from('print_shops').select('id').eq('id',job.shop_id).eq('owner_id',user.id).maybeSingle()
  if(!shop)return response(req,{error:'You do not own this print job.'},403)
  const target=action==='complete'?'printed':'rejected'
  const allowed=action==='complete'?['pending','printing','printed']:['pending','printing','rejected']
  if(!allowed.includes(job.status))return response(req,{error:'This print job can no longer be changed.'},409)
  if(job.status!==target){
   const patch=action==='complete'?{status:'printed',printed_at:new Date().toISOString()}:{status:'rejected'}
   const {data:changed,error:updateError}=await db.from('print_shop_jobs').update(patch).eq('id',job.id).in('status',allowed.filter(s=>s!==target)).select('id').maybeSingle()
   if(updateError)throw updateError
   if(!changed)return response(req,{error:'The print job was updated by another operator.'},409)
  }
  if(job.file_deleted_at)return response(req,{status:target,deleted:true,cleanupPending:false})
  const {error:deleteError}=await db.storage.from('print-files').remove([job.file_path])
  if(deleteError)return response(req,{status:target,deleted:false,cleanupPending:true,message:'Status saved; storage cleanup will be retried by the administrator.'},200)
  const {error:markError}=await db.from('print_shop_jobs').update({file_deleted_at:new Date().toISOString()}).eq('id',job.id)
  if(markError)return response(req,{status:target,deleted:true,cleanupPending:true,message:'File deleted; cleanup timestamp could not be recorded.'},200)
  return response(req,{status:target,deleted:true,cleanupPending:false})
 }catch(e){console.error('print-shop-job-actions:',e instanceof Error?e.message:'unknown');return response(req,{error:'Could not finalize this print job.'},503)}
})
