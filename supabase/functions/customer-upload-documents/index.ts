import { checkRateLimit, getRequestUser, serviceClient } from '../_shared/auth.ts'
import { preflight, response } from '../_shared/http.ts'
const MAX_SIZE=10*1024*1024, MAX_FILES=5, MIME=new Set(['application/pdf','image/jpeg','image/png'])
function safeName(v:string){return v.normalize('NFKC').replace(/[^a-zA-Z0-9._-]/g,'_').replace(/^\.+/,'').slice(-120)||'customer-document'}
async function validSignature(f:File){const b=new Uint8Array(await f.slice(0,8).arrayBuffer());if(f.type==='application/pdf')return new TextDecoder().decode(b.slice(0,5))==='%PDF-';if(f.type==='image/png')return b.length>=8&&b[0]===137&&b[1]===80&&b[2]===78&&b[3]===71&&b[4]===13&&b[5]===10&&b[6]===26&&b[7]===10;if(f.type==='image/jpeg')return b.length>=3&&b[0]===255&&b[1]===216&&b[2]===255;return false}
Deno.serve(async(request)=>{
 const early=preflight(request);if(early)return early;
 let admin:any;const paths:string[]=[];
 try{
  const user=await getRequestUser(request);if(!user)return response(request,{error:'Customer sign-in required.'},401);
  admin=serviceClient();if(!await checkRateLimit(admin,request,'customer-document-upload',user.id,12,60))return response(request,{error:'Too many uploads. Please wait before trying again.'},429);
  const form=await request.formData(),tracking=String(form.get('trackingId')??'').trim().toUpperCase(),files=form.getAll('files').filter((x):x is File=>x instanceof File&&x.size>0);
  if(!/^BABA-[A-Z0-9]{10}$/.test(tracking))return response(request,{error:'A valid application reference is required.'},400);
  if(!files.length||files.length>MAX_FILES)return response(request,{error:'Choose between one and five files.'},400);
  if(files.reduce((n,f)=>n+f.size,0)>MAX_FILES*MAX_SIZE)return response(request,{error:'Selected files exceed the upload limit.'},413);
  const {data:app,error:appError}=await admin.from('applications').select('id,user_id,status').eq('tracking_id',tracking).maybeSingle();
  if(appError)throw appError;if(!app||app.user_id!==user.id)return response(request,{error:'Application not found for this customer account.'},404);
  if(['Completed','Rejected'].includes(app.status))return response(request,{error:'Documents cannot be added to a closed application.'},409);
  const names:string[]=[];
  for(const file of files){
   if(!MIME.has(file.type)||file.size>MAX_SIZE||!(await validSignature(file)))throw new Error('Only genuine PDF, JPG and PNG files up to 10 MB each are accepted.');
   const path='customer/'+user.id+'/'+app.id+'/'+crypto.randomUUID()+'-'+safeName(file.name);
   const {error:upError}=await admin.storage.from('application-documents').upload(path,file,{contentType:file.type,upsert:false});if(upError)throw upError;paths.push(path);
   const {error:metaError}=await admin.from('application_documents').insert({application_id:app.id,file_name:file.name.slice(0,255),storage_path:path,mime_type:file.type,file_size_bytes:file.size,is_customer_visible:false,uploaded_by:user.id});if(metaError)throw metaError;
   names.push(file.name.slice(0,120));
  }
  return response(request,{uploaded:names.length,files:names},201,{'Cache-Control':'no-store, private'});
 }catch(reason){
  if(admin&&paths.length){try{await admin.storage.from('application-documents').remove(paths)}catch{};try{await admin.from('application_documents').delete().in('storage_path',paths)}catch{}}
  const msg=reason instanceof Error?reason.message:'unknown';console.error('customer-upload-documents failed:',msg.slice(0,120));
  return response(request,{error:msg.includes('Customer sign-in')?'Customer sign-in required.':msg.startsWith('Only genuine')?msg:'The documents could not be uploaded. Please try again.'},msg.includes('Customer sign-in')?401:500,{'Cache-Control':'no-store'});
 }
})
