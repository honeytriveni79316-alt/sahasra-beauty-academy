// Deploy in the Supabase Dashboard as "sahasra-api", with gateway JWT verification OFF.
// Every privileged route checks admin or student authorization itself.
import { createClient } from "npm:@supabase/supabase-js@2.89.0";
import { PDFDocument } from "npm:pdf-lib@1.17.1";
import QRCode from "npm:qrcode@1.5.4";
const URL0 = Deno.env.get("SUPABASE_URL")!;
const DB_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS")||"{}").default;
const PUBLIC_KEY = Deno.env.get("SUPABASE_ANON_KEY") || JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS")||"{}").default;
const SITE = Deno.env.get("PUBLIC_SITE_URL") || "";
const ADMIN_ID = Deno.env.get("ADMIN_USER_ID") || "";
const db = createClient(URL0, DB_KEY, { auth: {persistSession:false,autoRefreshToken:false} });
const table = "academy_records";
const authOpts = {persistSession:false,autoRefreshToken:false};
const origin = (()=>{try{const u=new URL(SITE);return u.protocol==="https:"?u.origin:""}catch{return ""}})();
const cors = {"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Headers":"authorization, apikey, content-type, x-client-info","Access-Control-Allow-Methods":"GET, POST, PUT, DELETE, OPTIONS","Vary":"Origin"};
type Obj = Record<string,any>;
class HttpError extends Error{constructor(message:string,public status=400){super(message)}}
const fail=(m:string,s=400):never=>{throw new HttpError(m,s)};
const check=(r:any)=>{if(r.error){if(r.error.code==="23505")fail("Duplicate record",409);console.error("Database or storage operation failed",r.error.code||r.error.name);fail("Operation failed; try again",500)}return r.data};
const json=(b:any,status=200)=>new Response(JSON.stringify(b),{status,headers:{...cors,"Content-Type":"application/json","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
const binary=(b:Uint8Array|Blob,type:string,filename?:string)=>new Response(b as any,{headers:{...cors,"Content-Type":type,"Cache-Control":"private,no-store","X-Content-Type-Options":"nosniff",...(filename?{"Content-Disposition":'attachment; filename="'+filename+'"'}:{})}});
function text(v:any,label:string,max=300,optional=false){if((v===undefined||v===null||v==="")&&optional)return "";if(typeof v!=="string"||!v.trim()||v.trim().length>max)fail("Invalid "+label);return v.trim()}
function ident(v:any){const s=text(v,"ID",128);if(!/^[A-Za-z0-9_-]+$/.test(s))fail("Invalid ID");return s}
function money(v:any,label:string){if(typeof v!=="number"||!Number.isFinite(v)||v<0||v>10000000||Math.abs(v*100-Math.round(v*100))>0.00001)fail("Invalid "+label);return v}
function qty(v:any){if(!Number.isInteger(v)||v<0||v>10000000)fail("Invalid stock or quantity");return v}
function date(v:any){if(!v)return "";if(typeof v!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(v)||!Number.isFinite(Date.parse(v)))fail("Invalid date");return v}
function image(v:any){if(!v)return "";try{const u=new URL(text(v,"image URL",2000));if(u.protocol!=="https:")fail("Use an HTTPS image URL");return u.href}catch{fail("Invalid image URL")}}
const passwordOk=(v:any)=>typeof v==="string"&&v.length>=8&&new TextEncoder().encode(v).length<=72;
const randomId=()=>crypto.randomUUID();
const bearer=(req:Request)=>(req.headers.get("authorization")||"").replace(/^Bearer\s+/i,"");
const publicCert=(s:Obj)=>({name:s.name,course:s.course,issueDate:s.issueDate,status:s.status});
const verifyURL=(id:string)=>{const u=new URL(SITE);u.hash="verify/"+encodeURIComponent(id);return u.href};
const sha256=async(v:string)=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(v)))).map(x=>x.toString(16).padStart(2,"0")).join("");
async function limit(bucket:string,max:number,seconds:number){if(!check(await db.rpc("academy_allow_request",{p_bucket:bucket,p_limit:max,p_seconds:seconds})))fail("Too many attempts. Please try again later.",429)}
async function read(kind:string,id:string){const row=check(await db.from(table).select("body").eq("kind",kind).eq("id",id).maybeSingle());return row?.body as Obj|undefined}
async function find(kind:string,field:string,value:string){const row=check(await db.from(table).select("body").eq("kind",kind).eq("body->>"+field,value).limit(1).maybeSingle());return row?.body as Obj|undefined}
async function list(kind:string,opts:{active?:boolean,cap?:number}={}){
 const all:Obj[]=[];const cap=opts.cap||10000;
 for(let offset=0;offset<cap;offset+=500){
 let q=db.from(table).select("body").eq("kind",kind).order("created_at",{ascending:kind!=="orders"}).order("id");
 if(opts.active)q=q.eq("body->>active","true");
 const rows=check(await q.range(offset,Math.min(offset+499,cap-1)));
 all.push(...rows.map((r:Obj)=>r.body));if(rows.length<500)break;
 }return all;
}
async function insert(kind:string,id:string,body:Obj){check(await db.from(table).insert({kind,id,body}))}
async function replace(kind:string,id:string,body:Obj){check(await db.from(table).update({body}).eq("kind",kind).eq("id",id))}
async function remove(kind:string,id:string){check(await db.from(table).delete().eq("kind",kind).eq("id",id))}
async function requireAdmin(req:Request){const token=bearer(req);if(!token||!ADMIN_ID)fail("Sign in required",401);const r=await db.auth.getUser(token);if(r.error||r.data.user?.id!==ADMIN_ID)fail("Sign in required",401)}
async function input(req:Request){const n=Number(req.headers.get("content-length")||0);if(n>2*1024*1024)fail("Request too large",413);const body=await req.text();if(new TextEncoder().encode(body).length>2*1024*1024)fail("Request too large",413);try{return JSON.parse(body)}catch{fail("Invalid JSON")}}
async function catalog(admin=false){
 const [p,b,c,cat,settings]=await Promise.all([list("products",{active:!admin}),list("banners",{active:!admin}),list("courses",{active:!admin}),list("categories"),read("settings","store")]);
 return {products:p.filter(x=>!x.archived).map(x=>{if(admin)return x;const {costPrice,...safe}=x;return safe}),banners:b.filter(x=>!x.archived),courses:c.filter(x=>!x.archived),categories:cat.map(x=>x.name),settings:settings||{brand:"Sahasra Beauty Academy",whatsapp:"918247731232"}};
}
async function validate(kind:string,b:Obj,old?:Obj,categories?:Set<string>):Promise<Obj>{
 if(!b||typeof b!=="object"||Array.isArray(b))fail("Invalid record");
 if(kind==="products"){
 const category=text(b.category,"category",100);if(categories?!categories.has(category):!await read("categories",category))fail("Category does not exist");
 const mrp=money(b.mrp||0,"MRP"),price=money(b.price,"price");if(mrp&&price>mrp)fail("Selling price cannot exceed MRP");
 const id=ident(b.id||randomId());if(old&&id!==old.id)fail("Product ID cannot be changed");
 return {id,name:text(b.name,"name",200),category,brand:text(b.brand,"brand",120,true),price,mrp,costPrice:b.costPrice==null||b.costPrice===""?null:money(b.costPrice,"cost price"),stock:qty(b.stock),description:text(b.description,"description",1500,true),image:image(b.image),active:b.active!==false,featured:b.featured===true};
 }
 if(kind==="banners"){const start=date(b.start),end=date(b.end),target=text(b.target,"target",150);if(start&&end&&start>end)fail("Invalid banner dates");if(!/^(shop|courses|certificates|verify|product\/[A-Za-z0-9_-]+)$/.test(target))fail("Invalid banner link");return {title:text(b.title,"headline",150),subtitle:text(b.subtitle,"subtitle",450),label:text(b.label,"button label",80),target,image:image(b.image),start,end,active:b.active!==false}}
 if(kind==="courses"){const name=text(b.name,"course name",150);if(old&&old.name!==name&&await find("students","course",old.name))fail("Course is assigned to students. Create a new course instead.");return {name,duration:text(b.duration,"duration",80),description:text(b.description,"description",1500),active:b.active!==false}}
 if(kind==="students"){
 const roll=text(b.roll,"roll number",80).toUpperCase(),course=text(b.course,"course",150);
 const c=await find("courses","name",course);if(!c||c.archived)fail("Course does not exist");
 const issueDate=date(b.issueDate);if(!issueDate)fail("Issue date required");
 const out:Obj={name:text(b.name,"student name",120),roll,course,issueDate,status:b.status==="revoked"?"revoked":"valid"};
 if(!old||b.password){if(!passwordOk(b.password))fail("Use a password of 8–72 UTF-8 bytes");out.passwordHash=check(await db.rpc("academy_hash_password",{p_password:b.password}))}
 if(!old)out.verificationId=randomId();
 return out;
 }
 if(kind==="orders"){if(!old||!["inquiry","confirmed","shipped","delivered","cancelled"].includes(b.status))fail("Invalid order status");return {status:b.status}}
 fail("Unsupported collection",404);
}
function getFile(form:FormData,limitBytes:number){const f=form.get("file");if(!(f instanceof File)||!f.size||f.size>limitBytes)fail("Choose a valid file within the upload limit");return f as File}
function imageMime(b:Uint8Array){const v=(a:number,z:number)=>new TextDecoder().decode(b.slice(a,z));if(b.length>=12&&v(0,4)==="RIFF"&&v(8,12)==="WEBP")return "image/webp";if([137,80,78,71,13,10,26,10].every((n,i)=>b[i]===n))return "image/png";if(b[0]===255&&b[1]===216&&b[2]===255)return "image/jpeg";return ""}
async function handle(req:Request):Promise<Response>{
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers:cors});
 if(!origin||!ADMIN_ID||!DB_KEY||!PUBLIC_KEY)fail("Deployment configuration incomplete",503);
 const requestOrigin=req.headers.get("origin");if(requestOrigin&&requestOrigin!==origin)fail("Origin not allowed",403);
 const url=new URL(req.url);const prefix=url.pathname.indexOf("/sahasra-api");if(prefix<0)fail("Route not found",404);
 const route=url.pathname.slice(prefix+"/sahasra-api".length)||"/";
 const method=req.method;
 if(route==="/health"&&method==="GET"){await read("settings","store");return json({ok:true})}
 if(route==="/catalog"&&method==="GET")return json(await catalog());
 if(route==="/admin/login"&&method==="POST"){
 await limit("admin-login-global",20,60);const b=await input(req);
 const email=text(b.email,"email",320);if(typeof b.password!=="string"||b.password.length>150)fail("Invalid credentials",401);
 const client=createClient(URL0,PUBLIC_KEY,{auth:authOpts});
 const r=await client.auth.signInWithPassword({email,password:b.password});
 if(r.error||!r.data.session||r.data.user.id!==ADMIN_ID)fail("Invalid credentials",401);
 return json({token:r.data.session.access_token});
 }
 if(route==="/student/login"&&method==="POST"){
 const b=await input(req),roll=text(b.roll,"roll number",80).toUpperCase();
 await limit("student-global",60,60);await limit("student-"+await sha256(roll),8,900);
 const s=await find("students","roll",roll);
 if(!s||s.status!=="valid"||!passwordOk(b.password)||!check(await db.rpc("academy_check_password",{p_password:b.password,p_hash:s.passwordHash})))fail("Invalid roll number or password",401);
 if(!s.pdfKey)fail("Certificate has not been uploaded",404);
 const raw=randomId()+randomId(),token_hash=await sha256(raw);
 check(await db.from("academy_student_sessions").delete().lt("expires_at",new Date().toISOString()));
 check(await db.from("academy_student_sessions").insert({token_hash,student_id:s.id,expires_at:new Date(Date.now()+10*60000).toISOString()}));
 return json({token:raw,certificate:publicCert(s)});
 }
 if(route==="/student/download"&&method==="GET"){
 const t=bearer(req);if(t.length!==72)fail("Sign in required",401);
 const session=check(await db.from("academy_student_sessions").select("student_id").eq("token_hash",await sha256(t)).gt("expires_at",new Date().toISOString()).maybeSingle());
 if(!session)fail("Sign in required",401);
 const s=await read("students",session.student_id);if(!s?.pdfKey||s.status!=="valid")fail("Certificate unavailable",404);
 return binary(check(await db.storage.from("sahasra-certificates").download(s.pdfKey)),"application/pdf","certificate.pdf");
 }
 const verify=route.match(/^\/verify\/([^/]+)$/);
 if(verify&&method==="GET"){
 const s=await find("students","verificationId",ident(decodeURIComponent(verify[1])));
 if(!s||s.status!=="valid"||!s.pdfKey)fail("Certificate not found or revoked",404);
 return json(publicCert(s));
 }
 if(route==="/orders"&&method==="POST"){
 const b=await input(req),name=text(b.name,"customer name",120),phone=text(b.phone,"mobile number",25),address=text(b.address,"address",600),pin=text(b.pin,"PIN",6);
 if(!/^\d{6}$/.test(pin)||!/^[+\d ()-]{10,18}$/.test(phone))fail("Invalid phone number or PIN");
 await limit("orders-global",60,60);await limit("order-"+await sha256(phone.replace(/\D/g,"")),12,600);
 if(!Array.isArray(b.items)||!b.items.length||b.items.length>100)fail("Invalid order items");
 const ids=new Set<string>(),items:Obj[]=[];
 for(const line of b.items){const id=ident(line.id),n=qty(line.qty);if(n<1||ids.has(id))fail("Invalid quantity or duplicate product");ids.add(id);const p=await read("products",id);if(!p||!p.active||p.archived||p.stock<n)fail("Product unavailable or insufficient stock");items.push({id,name:p.name,qty:n,price:p.price})}
 const total=Math.round(items.reduce((n,o)=>n+o.price*o.qty,0)*100)/100,id="ORD-"+randomId();
 await insert("orders",id,{id,name,phone,address,pin,items,total,status:"inquiry",createdAt:new Date().toISOString()});return json({id,items,total},201);
 }
 if(!route.startsWith("/admin/"))fail("Route not found",404);
 await requireAdmin(req);
 if(route==="/admin/data"&&method==="GET"){
 const [c,students,orders]=await Promise.all([catalog(true),list("students"),list("orders",{cap:500})]);
 return json({...c,students:students.map(({passwordHash,pdfKey,...s})=>({...s,certificateUploaded:!!pdfKey})),orders});
 }
 if(route==="/admin/settings"&&method==="PUT"){const b=await input(req),brand=text(b.brand,"brand",120),whatsapp=text(b.whatsapp,"WhatsApp",25,true).replace(/\D/g,"");if(whatsapp&&!/^\d{10,15}$/.test(whatsapp))fail("Invalid international number");await replace("settings","store",{brand,whatsapp});return json({ok:true})}
 if(route==="/admin/image"&&method==="POST"){
 if(Number(req.headers.get("content-length")||0)>1200000)fail("Image request too large",413);
 const f=getFile(await req.formData(),1048576),buf=new Uint8Array(await f.arrayBuffer()),mime=imageMime(buf);if(!mime||mime!==f.type)fail("Upload a valid JPG, PNG or WebP");
 const path=randomId()+"."+({"image/webp":"webp","image/jpeg":"jpg","image/png":"png"} as Obj)[mime];
 check(await db.storage.from("sahasra-images").upload(path,buf,{contentType:mime,cacheControl:"86400",upsert:false}));
 return json({url:db.storage.from("sahasra-images").getPublicUrl(path).data.publicUrl},201);
 }
 const qr=route.match(/^\/admin\/qr\/([^/]+)$/);
 if(qr&&method==="GET"){const s=await find("students","verificationId",ident(decodeURIComponent(qr[1])));if(!s)fail("Student not found",404);return binary(await QRCode.toBuffer(verifyURL(s.verificationId),{width:512,margin:3,errorCorrectionLevel:"M"}),"image/png")}
 const pdf=route.match(/^\/admin\/students\/([^/]+)\/pdf$/);
 if(pdf&&method==="POST"){
 const s=await read("students",ident(decodeURIComponent(pdf[1])));if(!s)fail("Student not found",404);
 if(Number(req.headers.get("content-length")||0)>10200000)fail("PDF request too large",413);
 const f=getFile(await req.formData(),10000000),bytes=new Uint8Array(await f.arrayBuffer());
 if(f.type!=="application/pdf"||new TextDecoder().decode(bytes.slice(0,5))!=="%PDF-")fail("Upload a valid PDF");
 let doc;try{doc=await PDFDocument.load(bytes)}catch{fail("Invalid or encrypted PDF")}
 const page=doc!.getPages()[0];if(!page)fail("PDF has no pages");
 const qr=await doc!.embedPng(await QRCode.toBuffer(verifyURL(s.verificationId),{width:512,margin:3,errorCorrectionLevel:"M"}));
 const side=Math.min(90,page.getWidth()/5,page.getHeight()/5);page.drawImage(qr,{x:page.getWidth()-side-18,y:18,width:side,height:side});
 const out=await doc!.save();if(out.length>12582912)fail("Stamped PDF too large; upload a smaller file");
 const key=s.id+"/"+randomId()+".pdf";
 check(await db.storage.from("sahasra-certificates").upload(key,out,{contentType:"application/pdf",upsert:false}));
 // Optimistic concurrency: do not overwrite a concurrently changed student record.
 const updated=check(await db.from(table).update({body:{...s,pdfKey:key}}).eq("kind","students").eq("id",s.id).eq("body",JSON.stringify(s)).select("id"));
 if(!updated.length){await db.storage.from("sahasra-certificates").remove([key]);fail("Student changed. Retry upload.",409)}
 if(s.pdfKey)await db.storage.from("sahasra-certificates").remove([s.pdfKey]);
 return json({ok:true,verificationUrl:verifyURL(s.verificationId)});
 }
 if(route==="/admin/products/import"&&method==="POST"){
 const b=await input(req);if(!Array.isArray(b)||!b.length||b.length>1000)fail("Import 1 to 1,000 products");
 const ids=new Set(),rows=[];const categories=new Set<string>((await list("categories")).map(x=>x.name));for(const x of b){const p=await validate("products",x,undefined,categories);if(ids.has(p.id))fail("Duplicate ID");ids.add(p.id);rows.push({kind:"products",id:p.id,body:p})}
 check(await db.from(table).insert(rows));return json({count:rows.length},201);
 }
 if(route==="/admin/categories"&&method==="POST"){const b=await input(req),name=text(b.name,"category",100);await insert("categories",name,{name});return json({ok:true},201)}
 const category=route.match(/^\/admin\/categories\/([^/]+)$/);
 if(category){
 const id=text(decodeURIComponent(category[1]),"category",100);
 if(method==="PUT"){const b=await input(req),name=text(b.name,"category",100);check(await db.rpc("academy_rename_category",{p_old:id,p_new:name}));return json({ok:true})}
 if(method==="DELETE"){if(await find("products","category",id))fail("Reassign products before deleting category");await remove("categories",id);return json({ok:true})}
 }
 const rec=route.match(/^\/admin\/(products|banners|courses|students|orders)(?:\/([^/]+))?$/);
 if(rec){
 const kind=rec[1],id=rec[2]?ident(decodeURIComponent(rec[2])):"";
 if(method==="POST"&&!id&&kind!=="orders"){const b=await input(req),body=await validate(kind,b),newId=body.id||ident(b.id||randomId());await insert(kind,newId,{...body,id:newId});return json({id:newId},201)}
 if(method==="PUT"&&id){const old=await read(kind,id);if(!old)fail("Record not found",404);const b=await input(req),body=await validate(kind,b,old);const saved={...old,...body,id};const updated=check(await db.from(table).update({body:saved}).eq("kind",kind).eq("id",id).eq("body",JSON.stringify(old)).select("id"));if(!updated.length)fail("Record changed. Retry.",409);if(kind==="students"&&b.password)await db.from("academy_student_sessions").delete().eq("student_id",id);return json({ok:true})}
 if(method==="DELETE"&&id&&kind!=="orders"){const old=await read(kind,id);if(!old)fail("Record not found",404);await replace(kind,id,kind==="students"?{...old,status:"revoked"}:{...old,active:false,archived:true});if(kind==="students")await db.from("academy_student_sessions").delete().eq("student_id",id);return json({ok:true})}
 }
 fail("Route not found",404);
}
Deno.serve(async req=>{try{return await handle(req)}catch(e){if(e instanceof HttpError)return json({error:e.message},e.status);console.error("Request failed",e instanceof Error?e.name:"Unknown");return json({error:"Request failed; contact the administrator"},500)}});
