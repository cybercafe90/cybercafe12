import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.57.0'

const cors = (req: Request) => {
  const origin = req.headers.get('origin') ?? ''
  const allowed = ['https://babacybercafe.in','https://www.babacybercafe.in']
  let ok = allowed.includes(origin)
  try { const u = new URL(origin); ok ||= u.protocol === 'https:' && u.hostname.endsWith('.babacybercafe.pages.dev') } catch {}
  return { 'Access-Control-Allow-Origin': ok ? origin : 'https://babacybercafe.in', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Vary': 'Origin' }
}
const reply = (req: Request, body: unknown, status=200) => new Response(JSON.stringify(body), { status, headers: { ...cors(req), 'Content-Type':'application/json', 'Cache-Control':'no-store' } })
const sha = async (s: string) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)))).map(x=>x.toString(16).padStart(2,'0')).join('')
const validToken = (s: unknown): s is string => typeof s === 'string' && /^[A-Za-z0-9_-]{32,96}$/.test(s)
const validSlug = (s: unknown): s is string => typeof s === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s)
const adminClient = () => {
 const url=Deno.env.get('SUPABASE_URL'),key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
 if(!url||!key) throw new Error('Print backend is not configured.')
 return createClient(url,key,{auth:{autoRefreshToken:false,persistSession:false}})
}
const rateLimit = async (db: ReturnType<typeof adminClient>, req: Request, scope: string, windowSeconds: number, limit: number) => {
 const ip=req.headers.get('cf-connecting-ip')??'unknown'
 const hash=await sha(ip+'|'+scope)
 const {data,error}=await db.rpc('consume_print_shop_rate_limit',{p_scope_hash:hash,p_window_seconds:windowSeconds,p_limit:limit})
 if(error)throw new Error('Print rate limiter is unavailable.')
 return data===true
}
Deno.serve(async req => {
 if(req.method==='OPTIONS') return new Response('ok',{headers:cors(req)})
 if(req.method!=='POST') return reply(req,{error:'Method not allowed.'},405)
 const origin=req.headers.get('origin')??''
 if(origin && cors(req)['Access-Control-Allow-Origin']!==origin) return reply(req,{error:'Origin not allowed.'},403)
 try {
  const raw=await req.text(); if(raw.length>12000) return reply(req,{error:'Request too large.'},413)
  const b=JSON.parse(raw); const db=adminClient()
  if(b.action==='admin_create' || b.action==='admin_purge') {
   const bearer=req.headers.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1]
   if(!bearer) return reply(req,{error:'Administrator sign-in required.'},401)
   const url=Deno.env.get('SUPABASE_URL')!,anon=Deno.env.get('SUPABASE_ANON_KEY')!
   const authClient=createClient(url,anon,{global:{headers:{Authorization:'Bearer '+bearer}},auth:{autoRefreshToken:false,persistSession:false}})
   const {data:{user}}=await authClient.auth.getUser(bearer)
   if(!user) return reply(req,{error:'Invalid administrator session.'},401)
   const {data:role}=await db.from('user_roles').select('role').eq('user_id',user.id).eq('role','owner').maybeSingle()
   if(!role) return reply(req,{error:'Super Admin access required.'},403)
   if(b.action==='admin_create') {
    const email=String(b.email??'').trim().toLowerCase(),name=String(b.name??'').trim(),slug=String(b.slug??'').trim().toLowerCase(),phone=String(b.phone??'').trim()
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||name.length<2||!validSlug(slug)||!/^\\+?[0-9]{10,15}$/.test(phone)) return reply(req,{error:'Enter a valid owner email, shop name, slug and phone.'},400)
    const tier=String(b.planTier??'199');if(!['199','499','999','1999'].includes(tier))return reply(req,{error:'Invalid plan.'},400)
    let ownerId=String(b.ownerId??'')
    if(!ownerId) {
     const {data:invited,error:inviteError}=await db.auth.admin.inviteUserByEmail(email)
     if(inviteError||!invited.user) throw new Error('Owner invitation could not be sent.')
     ownerId=invited.user.id
    }
    const trial=b.subscriptionStatus==='trial',active=b.subscriptionStatus==='active'
    const end=trial||active?new Date(Date.now()+(Number(b.trialDays)||30)*86400000).toISOString():null
    const {data:created,error:createError}=await db.from('print_shops').insert({slug,name,owner_id:ownerId,phone,bw_rate:Number(b.bwRate??2),color_rate:Number(b.colorRate??10),duplex_discount:Number(b.duplexDiscount??0),plan_tier:tier,subscription_status:active?'active':trial?'trial':'expired',subscription_ends_at:end,is_active:true}).select('id,slug,name').single()
    if(createError||!created)throw new Error('Shop could not be created. Check for a duplicate slug or owner.')
    return reply(req,{shop:created,invited:Boolean(!b.ownerId)})
   }
   const cutoff=Date.now()-2*60*60*1000
   const {data:shops,error:shopError}=await db.from('print_shops').select('id')
   if(shopError)throw shopError
   let deleted=0
   for(const s of shops??[]) {
    const {data:files,error:listError}=await db.storage.from('print-files').list(s.id,{limit:1000})
    if(listError)throw listError
    const stale=(files??[]).filter(f=>f.name && (Date.parse(f.created_at??f.updated_at??'')||Date.now())<cutoff)
    if(stale.length){const {error:removeError}=await db.storage.from('print-files').remove(stale.map(f=>s.id+'/'+f.name));if(removeError)throw removeError;deleted+=stale.length}
   }
   return reply(req,{deletedFiles:deleted})
  }
  if(b.action==='shop') {
   if(!validSlug(b.slug)) return reply(req,{error:'Shop not found.'},404)
   const {data:shop}=await db.from('print_shops').select('id,slug,name,bw_rate,color_rate,duplex_discount,is_active,subscription_status,subscription_ends_at').eq('slug',b.slug).maybeSingle()
   if(!shop) return reply(req,{error:'Shop not found.'},404)
   const active=shop.is_active && ['active','trial'].includes(shop.subscription_status) && (!shop.subscription_ends_at || new Date(shop.subscription_ends_at)>new Date())
   return reply(req,{shop:{id:shop.id,slug:shop.slug,name:shop.name,bw_rate:shop.bw_rate,color_rate:shop.color_rate,duplex_discount:shop.duplex_discount,active}})
  }
  if(b.action==='prepare') {
   if(!validSlug(b.slug)) return reply(req,{error:'Invalid shop.'},400)
   const {data:shop}=await db.from('print_shops').select('id,is_active,subscription_status,subscription_ends_at').eq('slug',b.slug).maybeSingle()
   if(!shop||!shop.is_active||!['active','trial'].includes(shop.subscription_status)||(shop.subscription_ends_at&&new Date(shop.subscription_ends_at)<=new Date())) return reply(req,{error:'Printing Temporarily Paused'},403)
   if(!await rateLimit(db,req,'upload:'+shop.id,3600,20))return reply(req,{error:'Too many upload attempts. Try again later.'},429)
   const name=typeof b.fileName==='string'?b.fileName.replace(/[^a-zA-Z0-9._-]/g,'_').slice(0,180):''
   const size=Number(b.fileSize); const mime=String(b.contentType??'')
   const allowed=['application/pdf','image/jpeg','image/png','application/vnd.openxmlformats-officedocument.wordprocessingml.document']
   if(!name||!allowed.includes(mime)||!Number.isSafeInteger(size)||size<1||size>25*1024*1024) return reply(req,{error:'Upload a PDF, JPG, PNG or DOCX file up to 25 MB.'},400)
   const path=shop.id+'/'+crypto.randomUUID()+'-'+name
   const {data,error}=await db.storage.from('print-files').createSignedUploadUrl(path,{upsert:false})
   if(error||!data?.token) throw new Error('Secure upload could not be created.')
   return reply(req,{shopId:shop.id,path,token:data.token})
  }
  if(b.action==='create') {
   const shopId=String(b.shopId??''),path=String(b.path??''),tracking=String(b.trackingToken??'')
   if(!/^[0-9a-f-]{36}$/i.test(shopId)||!path.startsWith(shopId+'/')||!validToken(tracking)) return reply(req,{error:'Invalid print request.'},400)
   const pages=Number(b.pageCount),copies=Number(b.copies),mode=b.colorMode==='color'?'color':'bw',sides=b.sides==='duplex'?'duplex':'single'
   if(!Number.isInteger(pages)||pages<1||pages>1000||!Number.isInteger(copies)||copies<1||copies>100) return reply(req,{error:'Check pages and copies.'},400)
   const {data:shop}=await db.from('print_shops').select('id,bw_rate,color_rate,duplex_discount,is_active,subscription_status,subscription_ends_at').eq('id',shopId).maybeSingle()
   if(!shop||!shop.is_active||!['active','trial'].includes(shop.subscription_status)||(shop.subscription_ends_at&&new Date(shop.subscription_ends_at)<=new Date())) return reply(req,{error:'Printing Temporarily Paused'},403)
   if(!await rateLimit(db,req,'job:'+shop.id,3600,10))return reply(req,{error:'Too many print requests. Please contact the shop counter.'},429)
   const leaf=path.split('/').pop()??''
   const {data:files,error:fileErr}=await db.storage.from('print-files').list(shopId,{search:leaf,limit:100})
   if(fileErr||!files?.some(f=>f.name===leaf)) return reply(req,{error:'The uploaded file could not be verified.'},400)
   const rate=mode==='color'?Number(shop.color_rate):Number(shop.bw_rate)
   const rawCost=pages*rate
   const amount=Math.max(0,rawCost-(sides==='duplex'?Math.min(Number(shop.duplex_discount),rawCost):0))*copies
   const day=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata'}).format(new Date())
   const {data:token,error:tokenErr}=await db.rpc('next_print_shop_token',{p_shop_id:shop.id,p_day:day})
   if(tokenErr||!Number.isInteger(token)) throw new Error('Token generation failed.')
   const {data:job,error}=await db.from('print_shop_jobs').insert({
    shop_id:shop.id,token_number:token,token_day:day,tracking_hash:await sha(tracking),
    file_name:String(b.fileName??leaf).slice(0,255),file_path:path,file_size_bytes:Number(b.fileSize)||1,
    page_count:pages,copies,color_mode:mode,sides,estimated_amount:amount,status:'pending'
   }).select('id,token_number,status,created_at').single()
   if(error||!job) throw new Error('Print job could not be saved.')
   return reply(req,{jobId:job.id,tokenNumber:job.token_number,status:job.status,estimatedAmount:amount})
  }
  if(b.action==='status') {
   const jobId=String(b.jobId??''),tracking=String(b.trackingToken??'')
   if(!/^[0-9a-f-]{36}$/i.test(jobId)||!validToken(tracking)) return reply(req,{error:'Invalid tracking details.'},400)
   if(!await rateLimit(db,req,'status:'+jobId,60,30))return reply(req,{error:'Too many status checks. Wait a moment.'},429)
   const {data:job}=await db.from('print_shop_jobs').select('id,token_number,status,created_at,printed_at').eq('id',jobId).eq('tracking_hash',await sha(tracking)).maybeSingle()
   if(!job) return reply(req,{error:'Print job not found.'},404)
   return reply(req,{job})
  }
  return reply(req,{error:'Unsupported action.'},400)
 } catch(e) {
  console.error('print-shop-orders:',e instanceof Error?e.message:'unknown')
  return reply(req,{error:'Print service temporarily unavailable.'},503)
 }
})
