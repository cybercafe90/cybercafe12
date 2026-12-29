import { preflight, response, isUuid } from '../_shared/http.ts'
import { serviceClient, verifyOwner } from '../_shared/auth.ts'

const tiers = ['199','499','999','1999']
const validSlug = (s: unknown): s is string => typeof s === 'string' && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(s) && s.length>=3 && s.length<=70
const validPhone = (s: unknown) => typeof s==='string' && /^\+?[0-9]{10,15}$/.test(s)
const validEmail = (s: unknown) => typeof s==='string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)
Deno.serve(async req=>{
 const early=preflight(req);if(early)return early
 const db=serviceClient()
 try{
  await verifyOwner(req,db)
  const body=await req.json()
  if(body.action==='overview'){
   const today=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Kolkata'}).format(new Date())
   const [active,expired,prints,revenue,shops]=await Promise.all([
    db.from('print_shops').select('id',{count:'exact',head:true}).eq('is_active',true).in('subscription_status',['active','trial']),
    db.from('print_shops').select('id',{count:'exact',head:true}).or('subscription_status.eq.expired,subscription_ends_at.lt.'+new Date().toISOString()),
    db.from('print_shop_jobs').select('id',{count:'exact',head:true}).eq('token_day',today).in('status',['printed','deleted']),
    db.from('print_shop_subscriptions').select('amount_inr').eq('status','paid'),
    db.from('print_shops').select('*').order('created_at',{ascending:false}).limit(500)
   ])
   if(active.error||expired.error||prints.error||revenue.error||shops.error)throw new Error('Could not load print shop metrics.')
   const totalRevenue=(revenue.data??[]).reduce((n,x)=>n+Number(x.amount_inr),0)
   return response(req,{metrics:{activeShops:active.count??0,expiredShops:expired.count??0,printsToday:prints.count??0,subscriptionRevenue:totalRevenue},shops:shops.data??[]})
  }
  if(body.action==='create_shop'){
   const name=String(body.name??'').trim(),slug=String(body.slug??''),email=String(body.ownerEmail??'').trim().toLowerCase(),phone=String(body.phone??'')
   const tier=String(body.planTier??'199'),status=String(body.subscriptionStatus??'trial')
   if(name.length<2||name.length>120||!validSlug(slug)||!validEmail(email)||!validPhone(phone)||!tiers.includes(tier)||!['trial','active','expired'].includes(status))return response(req,{error:'Check shop name, slug, owner email, phone, plan and status.'},400)
   const bw=Number(body.bwRate??2),color=Number(body.colorRate??10),discount=Number(body.duplexDiscount??0)
   if(!Number.isFinite(bw)||bw<0||bw>1000||!Number.isFinite(color)||color<0||color>1000||!Number.isFinite(discount)||discount<0||discount>1000)return response(req,{error:'Invalid print rates.'},400)
   let ownerId:string|null=null,ownerInvited=false
   for(let page=1;page<=20&&!ownerId;page++){
    const {data,error}=await db.auth.admin.listUsers({page,perPage:500})
    if(error)throw new Error('Could not verify owner account.')
    ownerId=data.users.find(x=>x.email?.toLowerCase()===email)?.id??null
    if(data.users.length<500)break
   }
   if(!ownerId){
    const {data,error}=await db.auth.admin.inviteUserByEmail(email,{redirectTo:'https://babacybercafe.in/partner'})
    if(error||!data.user)throw new Error('Owner invitation failed. Verify the email or create the account first.')
    ownerId=data.user.id
    ownerInvited=true
   }
   const ends=status==='trial'||status==='active'?new Date(Date.now()+30*86400000).toISOString():null
   const {data:shop,error}=await db.from('print_shops').insert({name,slug,owner_id:ownerId,phone,bw_rate:bw,color_rate:color,duplex_discount:discount,plan_tier:tier,subscription_status:status,subscription_ends_at:ends}).select('*').single()
   if(error)throw new Error(error.code==='23505'?'Shop slug already exists.':'Shop could not be created.')
   return response(req,{shop,ownerInvited})
  }
  if(body.action==='update_shop'){
   if(!isUuid(body.shopId))return response(req,{error:'Invalid shop.'},400)
   const patch:Record<string,unknown>={}
   if(typeof body.isActive==='boolean')patch.is_active=body.isActive
   if(['active','expired','trial'].includes(body.subscriptionStatus))patch.subscription_status=body.subscriptionStatus
   if(body.extendDays!==undefined){const days=Number(body.extendDays);if(!Number.isInteger(days)||days<1||days>3650)return response(req,{error:'Invalid extension period.'},400);const {data:s}=await db.from('print_shops').select('subscription_ends_at').eq('id',body.shopId).maybeSingle();patch.subscription_ends_at=new Date(Math.max(Date.now(),s?.subscription_ends_at?new Date(s.subscription_ends_at).getTime():0)+days*86400000).toISOString();patch.subscription_status='active'}
   if(!Object.keys(patch).length)return response(req,{error:'No valid changes supplied.'},400)
   const {data:shop,error}=await db.from('print_shops').update(patch).eq('id',body.shopId).select('*').single()
   if(error||!shop)throw new Error('Shop update failed.')
   return response(req,{shop})
  }
  if(body.action==='history'){
   if(!isUuid(body.shopId))return response(req,{error:'Invalid shop.'},400)
   const {data,error}=await db.from('print_shop_subscriptions').select('*').eq('shop_id',body.shopId).order('created_at',{ascending:false}).limit(100)
   if(error)throw new Error('Could not load billing history.')
   return response(req,{history:data??[]})
  }
  if(body.action==='purge'){
   const cutoff=Date.now()-2*60*60*1000,candidates:string[]=[]
   for(let rootOffset=0;;rootOffset+=1000){
    const {data:roots,error:rootError}=await db.storage.from('print-files').list('',{limit:1000,offset:rootOffset})
    if(rootError)throw new Error('Could not inspect print storage.')
    if(!roots?.length)break
    for(const entry of roots){
     if(entry.id){
      const created=Date.parse(entry.created_at??entry.updated_at??'')
      if(Number.isFinite(created)&&created<cutoff)candidates.push(entry.name)
      continue
     }
     for(let offset=0;;offset+=1000){
      const {data:files,error}=await db.storage.from('print-files').list(entry.name,{limit:1000,offset})
      if(error)throw new Error('Could not inspect a shop print folder.')
      if(!files?.length)break
      for(const file of files){
       if(!file.id)continue
       const created=Date.parse(file.created_at??file.updated_at??'')
       if(Number.isFinite(created)&&created<cutoff)candidates.push(entry.name+'/'+file.name)
      }
      if(files.length<1000)break
     }
    }
    if(roots.length<1000)break
   }
   let deletedCount=0
   for(let offset=0;offset<candidates.length;offset+=100){
    const batch=candidates.slice(offset,offset+100)
    const {data:linked,error:lookupError}=await db.from('print_shop_jobs').select('id,file_path,status,file_deleted_at').in('file_path',batch)
    if(lookupError)throw new Error('Could not verify print-file references.')
    const byPath=new Map((linked??[]).map(row=>[row.file_path,row]))
    const cleanable=batch.filter(path=>{const row=byPath.get(path);return !row||(['printed','rejected','deleted'].includes(row.status)&&!row.file_deleted_at)})
    if(!cleanable.length)continue
    const {error:removeError}=await db.storage.from('print-files').remove(cleanable)
    if(removeError)throw new Error('Some orphaned files could not be deleted.')
    const completedRows=cleanable.map(path=>byPath.get(path)).filter((row):row is NonNullable<typeof row>=>Boolean(row))
    if(completedRows.length){const {error:markError}=await db.from('print_shop_jobs').update({file_deleted_at:new Date().toISOString()}).in('id',completedRows.map(row=>row.id));if(markError)throw new Error('Files deleted but cleanup status could not be recorded.')}
    deletedCount+=cleanable.length
   }
   return response(req,{deletedCount})
  }
  return response(req,{error:'Unsupported admin action.'},400)
 }catch(e){const msg=e instanceof Error?e.message:'Request failed.';const status=/owner|sign in|unauthorized/i.test(msg)?403:503;return response(req,{error:msg},status)}
})
