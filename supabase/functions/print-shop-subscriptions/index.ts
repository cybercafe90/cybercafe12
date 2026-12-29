import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.57.0'
import { preflight, response } from '../_shared/http.ts'
import { serviceClient } from '../_shared/auth.ts'
const prices: Record<string,number> = {'199':199,'499':499,'999':999,'1999':1999}
const sha=async(value:string)=>hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value)))
const hex=(buf:ArrayBuffer)=>Array.from(new Uint8Array(buf)).map(x=>x.toString(16).padStart(2,'0')).join('')
async function hmac(secret:string,value:string){const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);return hex(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(value)))}
function equal(a:string,b:string){if(a.length!==b.length)return false;let n=0;for(let i=0;i<a.length;i++)n|=a.charCodeAt(i)^b.charCodeAt(i);return n===0}
async function razor(path:string,method:string,body?:unknown){const id=Deno.env.get('RAZORPAY_KEY_ID'),secret=Deno.env.get('RAZORPAY_KEY_SECRET');if(!id||!secret)throw new Error('Razorpay is not configured.');const r=await fetch('https://api.razorpay.com/v1'+path,{method,headers:{Authorization:'Basic '+btoa(id+':'+secret),'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error('Razorpay request failed.');return d}
Deno.serve(async req=>{
 const early=preflight(req);if(early)return early
 if(req.method!=='POST')return response(req,{error:'Method not allowed.'},405)
 try{
  const body=await req.json(),token=req.headers.get('authorization')?.match(/^Bearer\s+(.+)$/i)?.[1]
  if(!token)return response(req,{error:'Sign in required.'},401)
  const url=Deno.env.get('SUPABASE_URL')!,anon=Deno.env.get('SUPABASE_ANON_KEY')!
  const userClient=createClient(url,anon,{global:{headers:{Authorization:'Bearer '+token}},auth:{autoRefreshToken:false,persistSession:false}})
  const {data:{user},error:authError}=await userClient.auth.getUser(token)
  if(authError||!user)return response(req,{error:'Invalid session.'},401)
  const db=serviceClient(),shopId=String(body.shopId??''),tier=String(body.planTier??'')
  const {data:shop}=await db.from('print_shops').select('id,owner_id,name').eq('id',shopId).eq('owner_id',user.id).maybeSingle()
  if(!shop)return response(req,{error:'Shop ownership not verified.'},404)
  if(body.action==='create_order'){
   const {data:allowed,error:limitError}=await db.rpc('consume_print_shop_rate_limit',{p_scope_hash:await sha(user.id+'|'+shopId+'|billing'),p_window_seconds:3600,p_limit:8})
   if(limitError)throw new Error('Subscription rate limiter is unavailable.')
   if(allowed!==true)return response(req,{error:'Too many subscription orders. Try again later.'},429)
   if(!Object.prototype.hasOwnProperty.call(prices,tier))return response(req,{error:'Choose a valid subscription plan.'},400)
   const amount=prices[tier],order=await razor('/orders','POST',{amount:amount*100,currency:'INR',receipt:'BPRINT-'+crypto.randomUUID().replaceAll('-','').slice(0,18),notes:{product:'BABA_PRINT_SHOP_SUBSCRIPTION',shop_id:shopId,owner_id:user.id,plan_tier:tier}})
   if(!order.id||Number(order.amount)!==amount*100||order.currency!=='INR')throw new Error('Invalid Razorpay order.')
   const {error}=await db.from('print_shop_subscriptions').insert({shop_id:shopId,plan_tier:tier,amount_inr:amount,razorpay_order_id:order.id,status:'created'})
   if(error)throw new Error('Subscription order could not be recorded.')
   return response(req,{orderId:order.id,amount:order.amount,currency:'INR',keyId:Deno.env.get('RAZORPAY_KEY_ID'),shopName:shop.name})
  }
  if(body.action==='verify'){
   const orderId=String(body.razorpay_order_id??''),paymentId=String(body.razorpay_payment_id??''),signature=String(body.razorpay_signature??'')
   if(!orderId||!paymentId||!signature)return response(req,{error:'Missing payment verification fields.'},400)
   const {data:sub}=await db.from('print_shop_subscriptions').select('id,shop_id,plan_tier,amount_inr,status,razorpay_payment_id').eq('razorpay_order_id',orderId).eq('shop_id',shopId).maybeSingle()
   if(!sub)return response(req,{error:'Subscription order not found.'},404)
   if(sub.status==='paid')return response(req,{verified:sub.razorpay_payment_id===paymentId,activated:sub.razorpay_payment_id===paymentId})
   const secret=Deno.env.get('RAZORPAY_KEY_SECRET');if(!secret)throw new Error('Razorpay is not configured.')
   if(!equal(await hmac(secret,orderId+'|'+paymentId),signature))return response(req,{error:'Payment signature is invalid.'},401)
   const payment=await razor('/payments/'+encodeURIComponent(paymentId),'GET')
   if(payment.order_id!==orderId||payment.currency!=='INR'||Number(payment.amount)!==Number(sub.amount_inr)*100)return response(req,{error:'Payment does not match the expected order.'},409)
   if(payment.status==='failed'){await db.from('print_shop_subscriptions').update({status:'failed'}).eq('id',sub.id).eq('status','created');return response(req,{error:'Payment failed. Create a new subscription order to retry.'},409)}
   if(payment.status!=='captured')return response(req,{error:'Payment has not been captured yet.'},409)
   const {data:activated,error}=await db.rpc('activate_print_shop_subscription',{p_order_id:orderId,p_payment_id:paymentId,p_amount_inr:Number(sub.amount_inr)})
   if(error||activated!==true)throw new Error('Subscription activation failed. Contact support with your Razorpay payment ID.')
   return response(req,{verified:true,activated:true})
  }
  return response(req,{error:'Unsupported action.'},400)
 }catch(e){console.error('print-shop-subscriptions:',e instanceof Error?e.message:'unknown');return response(req,{error:'Subscription service temporarily unavailable.'},503)}
})
