import "dotenv/config";
import express from "express";import cors from "cors";import helmet from "helmet";import rateLimit from "express-rate-limit";import {MongoClient,Binary} from "mongodb";import bcrypt from "bcryptjs";import jwt from "jsonwebtoken";import multer from "multer";import QRCode from "qrcode";import {PDFDocument} from "pdf-lib";import {randomUUID} from "node:crypto";import {fileURLToPath} from "node:url";import {MAX_IMAGE_BYTES,MAX_STAMPED_PDF_BYTES,imageType,isLocalImagePath,readBinary} from "./media.mjs";
const env=process.env;
for(const k of ["MONGODB_URI","PUBLIC_SITE_URL","JWT_SECRET","ADMIN_EMAIL"]){if(!env[k]||env[k].includes("REPLACE_WITH"))throw Error("Configure "+k)}
// Prefer a pre-computed bcrypt hash. For no-terminal deployments, a new strong
// admin password may be injected from the host's encrypted secret manager.
let adminPasswordHash=env.ADMIN_PASSWORD_HASH;
if(!adminPasswordHash){
 const secret=env.ADMIN_PASSWORD;
 if(!secret||secret.includes("REPLACE_WITH")||secret.length<12||Buffer.byteLength(secret)>72)throw Error("Configure ADMIN_PASSWORD_HASH or a 12–72 byte ADMIN_PASSWORD secret");
 adminPasswordHash=await bcrypt.hash(secret,12);
}
delete env.ADMIN_PASSWORD;
if(!/^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/.test(adminPasswordHash))throw Error("Configure a valid bcrypt ADMIN_PASSWORD_HASH");
if(env.JWT_SECRET.length<32)throw Error("JWT_SECRET must be at least 32 characters");
const publicUrl=new URL(env.PUBLIC_SITE_URL),siteOrigin=publicUrl.origin;
if(publicUrl.protocol!=="https:"&&!(publicUrl.protocol==="http:"&&["localhost","127.0.0.1"].includes(publicUrl.hostname)))throw Error("PUBLIC_SITE_URL must use HTTPS");
const client=new MongoClient(env.MONGODB_URI,{maxPoolSize:10,serverSelectionTimeoutMS:10000});await client.connect();
const db=client.db(env.MONGODB_DB||"sahasra_beauty");const col=n=>db.collection(n);
for(const k of ["products","banners","courses","students","orders"])await col(k).createIndex({id:1},{unique:true});
await col("files").createIndex({id:1},{unique:true});
await col("students").createIndex({roll:1},{unique:true});await col("students").createIndex({verificationId:1},{unique:true});await col("products").createIndex({category:1,active:1});await col("categories").createIndex({name:1},{unique:true});
if(await col("categories").countDocuments()===0)await col("categories").insertMany(["Skin Care","Hair Care","Makeup","Waxing","Nail Care","Salon Tools"].map(name=>({name})));
await col("settings").updateOne({key:"store"},{$setOnInsert:{brand:"Sahasra Beauty Academy",whatsapp:"918247731232"}},{upsert:true});
const app=express();app.disable("x-powered-by");if(env.TRUST_PROXY==="1")app.set("trust proxy",1);
app.use(helmet({contentSecurityPolicy:{directives:{imgSrc:["'self'","data:","blob:","https:"],styleSrc:["'self'","'unsafe-inline'"],upgradeInsecureRequests:publicUrl.protocol==="http:"?null:[]}}}));app.use(cors({origin:siteOrigin,methods:["GET","POST","PUT","DELETE","OPTIONS"],allowedHeaders:["Content-Type","Authorization"]}));app.use(express.json({limit:"2mb"}));
app.use("/api",rateLimit({windowMs:60000,limit:180,standardHeaders:true,legacyHeaders:false,skip:req=>req.path.startsWith("/images/")}));
const authLimit=rateLimit({windowMs:15*60000,limit:10,standardHeaders:true,legacyHeaders:false,message:{error:"Too many login attempts. Try again later."}});
const orderLimit=rateLimit({windowMs:60000,limit:12,standardHeaders:true,legacyHeaders:false});
const wrap=fn=>async(req,res,next)=>{try{await fn(req,res,next)}catch(e){next(e)}};
const fail=(message,status=400)=>{const e=Error(message);e.status=status;throw e};
const str=(v,label,max=300,optional=false)=>{if(v==null||v===""){if(optional)return "";fail(label+" is required")}if(typeof v!=="string"||v.trim().length===0||v.length>max)fail("Invalid "+label);return v.trim()};
const money=(v,label)=>{if(typeof v!=="number"||!Number.isFinite(v)||v<0||v>10000000||Math.abs(v*100-Math.round(v*100))>1e-5)fail("Invalid "+label);return v};
const stock=v=>{if(!Number.isInteger(v)||v<0||v>10000000)fail("Invalid stock quantity");return v};
const ident=v=>{let s=str(v,"ID",128);if(!/^[a-zA-Z0-9_-]+$/.test(s))fail("Invalid ID");return s};
const httpsUrl=v=>{if(!v)return "";if(isLocalImagePath(v))return v;try{const u=new URL(v);if(u.protocol!=="https:")fail("Use HTTPS image URL");return u.href}catch{fail("Invalid image URL")}};
const cleanDate=v=>{if(!v)return "";if(typeof v!=="string"||!/^\d{4}-\d{2}-\d{2}$/.test(v)||!Number.isFinite(Date.parse(v)))fail("Invalid date");return v};
const token=(role,id)=>jwt.sign({role,sub:id},env.JWT_SECRET,{algorithm:"HS256",expiresIn:role==="admin"?"2h":"10m",issuer:"aurea-api",audience:"aurea-site"});
function requireRole(role){return (req,res,next)=>{try{const h=req.headers.authorization;if(!h?.startsWith("Bearer "))throw Error();const t=jwt.verify(h.slice(7),env.JWT_SECRET,{algorithms:["HS256"],issuer:"aurea-api",audience:"aurea-site"});if(t.role!==role)throw Error();req.auth=t;next()}catch{res.status(401).json({error:"Sign in required"})}}}
const publicCertificate=s=>({name:s.name,course:s.course,issueDate:s.issueDate,status:s.status});
const publicSetting=async()=>{const s=await col("settings").findOne({key:"store"});return {brand:!s.brand||s.brand==="Auréa Beauty & Academy"?"Sahasra Beauty Academy":s.brand,whatsapp:s.whatsapp}};
async function catalog(admin=false){const filter=admin?{archived:{$ne:true}}:{active:true};const opts={projection:{_id:0}};const [products,banners,courses,categories,settings]=await Promise.all([col("products").find(filter,admin?opts:{projection:{_id:0,costPrice:0}}).toArray(),col("banners").find(filter,opts).toArray(),col("courses").find(filter,opts).toArray(),col("categories").find({},{projection:{_id:0,name:1}}).toArray(),publicSetting()]);return {products,banners,courses,categories:categories.map(c=>c.name),settings}}
app.get("/api/health",wrap(async(_,res)=>{await db.command({ping:1});res.json({ok:true})}));app.get("/api/catalog",wrap(async(_,res)=>res.json(await catalog())));
app.post("/api/admin/login",authLimit,wrap(async(req,res)=>{const {email,password}=req.body||{};if(typeof email!=="string"||typeof password!=="string"||password.length>150||email.toLowerCase()!==env.ADMIN_EMAIL.toLowerCase()||!await bcrypt.compare(password,adminPasswordHash))fail("Invalid credentials",401);res.set("Cache-Control","no-store").json({token:token("admin",env.ADMIN_EMAIL)})}));
app.post("/api/student/login",authLimit,wrap(async(req,res)=>{const roll=str(req.body?.roll,"roll number",80).toUpperCase(),password=req.body?.password;const s=await col("students").findOne({roll,status:"valid"});if(!s||typeof password!=="string"||password.length>150||!await bcrypt.compare(password,s.passwordHash))fail("Invalid roll number or password",401);if(!s.pdfKey||!await col("files").findOne({id:s.pdfKey,kind:"certificate",studentId:s.id},{projection:{_id:1}}))fail("Certificate has not been uploaded",404);res.set("Cache-Control","no-store").json({token:token("student",s.id),certificate:publicCertificate(s)})}));
app.get("/api/verify/:id",wrap(async(req,res)=>{const s=await col("students").findOne({verificationId:ident(req.params.id),status:"valid",pdfKey:{$exists:true}});if(!s||!await col("files").findOne({id:s.pdfKey,kind:"certificate",studentId:s.id},{projection:{_id:1}}))fail("Certificate not found or revoked",404);res.set("Cache-Control","no-store").json(publicCertificate(s))}));
// Store bounded BSON Binary files in MongoDB, never in catalog documents.
const files=col("files");
app.get("/api/images/:id",rateLimit({windowMs:60000,limit:1200,standardHeaders:true,legacyHeaders:false}),wrap(async(req,res)=>{
 const f=await files.findOne({id:ident(req.params.id),kind:"image"});
 if(!f||!["image/webp","image/png","image/jpeg"].includes(f.contentType))fail("Image not found",404);
 res.set({"Content-Type":f.contentType,"Cache-Control":"public, max-age=86400","X-Content-Type-Options":"nosniff"}).send(readBinary(f.data));
}));
app.get("/api/student/download",requireRole("student"),wrap(async(req,res)=>{
 const s=await col("students").findOne({id:req.auth.sub,status:"valid"});
 if(!s?.pdfKey)fail("Certificate unavailable",404);
 const f=await files.findOne({id:s.pdfKey,kind:"certificate",studentId:s.id});
 if(!f)fail("Certificate unavailable",404);
 res.set({"Content-Type":"application/pdf","Content-Disposition":"attachment; filename=certificate.pdf","Cache-Control":"private,no-store","X-Content-Type-Options":"nosniff"}).send(readBinary(f.data));
}));
app.post("/api/orders",orderLimit,wrap(async(req,res)=>{const b=req.body||{},name=str(b.name,"customer name",120),phone=str(b.phone,"mobile number",25),address=str(b.address,"address",600),pin=str(b.pin,"PIN",6);if(!/^\d{6}$/.test(pin)||!/^[+\d ()-]{10,18}$/.test(phone))fail("Invalid phone number or PIN");if(!Array.isArray(b.items)||!b.items.length||b.items.length>100)fail("Invalid order items");const ids=new Set(),items=[];for(const line of b.items){const id=ident(line.id),qty=stock(line.qty);if(qty<1||ids.has(id))fail("Invalid quantity or duplicate product");ids.add(id);const p=await col("products").findOne({id,active:true});if(!p||p.stock<qty)fail("Product unavailable or insufficient stock");items.push({id,name:p.name,qty,price:p.price})}const total=Math.round(items.reduce((n,o)=>n+o.price*o.qty,0)*100)/100;const id="ORD-"+randomUUID();await col("orders").insertOne({id,name,phone,address,pin,items,total,status:"inquiry",createdAt:new Date()});res.status(201).json({id,items,total})}));
app.use("/api/admin",requireRole("admin"));
app.get("/api/admin/data",wrap(async(_,res)=>res.set("Cache-Control","no-store").json({...await catalog(true),students:(await col("students").find({},{projection:{_id:0,passwordHash:0}}).toArray()).map(({pdfKey,...student})=>({...student,certificateUploaded:!!pdfKey})),orders:await col("orders").find({},{projection:{_id:0}}).sort({createdAt:-1}).limit(500).toArray()})));
app.put("/api/admin/settings",wrap(async(req,res)=>{const brand=str(req.body.brand,"brand",120),whatsapp=str(req.body.whatsapp,"WhatsApp number",25,true).replace(/\D/g,"");if(whatsapp&&!/^\d{10,15}$/.test(whatsapp))fail("Invalid international number");await col("settings").updateOne({key:"store"},{$set:{brand,whatsapp}});res.json({ok:true})}));
const upload=multer({storage:multer.memoryStorage(),limits:{fileSize:10*1024*1024,files:1}});
app.post("/api/admin/image",upload.single("file"),wrap(async(req,res)=>{
 if(!req.file||req.file.size>MAX_IMAGE_BYTES)fail("Upload an optimized image up to 1 MB");
 const contentType=imageType(req.file.buffer);
 if(!contentType||contentType!==req.file.mimetype)fail("Upload a valid JPG, PNG or WebP");
 const id=randomUUID();
 await files.insertOne({id,kind:"image",contentType,data:new Binary(req.file.buffer),size:req.file.size,createdAt:new Date()});
 res.status(201).json({url:"/api/images/"+id});
}));
const verifyURL=id=>{const u=new URL(publicUrl.href);u.hash="verify/"+encodeURIComponent(id);return u.href};
app.get("/api/admin/qr/:id",wrap(async(req,res)=>{const s=await col("students").findOne({verificationId:ident(req.params.id)});if(!s)fail("Student not found",404);res.type("png").send(await QRCode.toBuffer(verifyURL(s.verificationId),{width:512,margin:3,errorCorrectionLevel:"M"}))}));
app.post("/api/admin/students/:id/pdf",upload.single("file"),wrap(async(req,res)=>{
 const s=await col("students").findOne({id:ident(req.params.id)});if(!s)fail("Student not found",404);
 if(!req.file||req.file.mimetype!=="application/pdf"||req.file.buffer.subarray(0,5).toString()!=="%PDF-")fail("Upload a valid PDF");
 let pdf;try{pdf=await PDFDocument.load(req.file.buffer)}catch{fail("Invalid or encrypted PDF")}
 const page=pdf.getPages()[0];if(!page)fail("PDF has no pages");
 const qr=await pdf.embedPng(await QRCode.toBuffer(verifyURL(s.verificationId),{width:512,margin:3,errorCorrectionLevel:"M"}));
 const side=Math.min(90,page.getWidth()/5,page.getHeight()/5);page.drawImage(qr,{x:page.getWidth()-side-18,y:18,width:side,height:side});
 const contents=Buffer.from(await pdf.save());if(contents.length>MAX_STAMPED_PDF_BYTES)fail("Stamped PDF exceeds the 12 MB storage limit. Upload a smaller file.");
 const key=randomUUID();
 await files.insertOne({id:key,kind:"certificate",studentId:s.id,contentType:"application/pdf",data:new Binary(contents),size:contents.length,createdAt:new Date()});
 // Compare-and-set prevents concurrent uploads from overwriting each other's file pointers.
 const oldPointer=s.pdfKey===undefined?{$exists:false}:s.pdfKey;
 const updated=await col("students").updateOne({id:s.id,pdfKey:oldPointer},{$set:{pdfKey:key}});
 if(!updated.matchedCount){await files.deleteOne({id:key,kind:"certificate",studentId:s.id});fail("Certificate changed. Retry the upload.",409)}
 if(s.pdfKey)await files.deleteOne({id:s.pdfKey,kind:"certificate",studentId:s.id}).catch(()=>console.warn("Obsolete certificate cleanup required"));
 res.json({ok:true,verificationUrl:verifyURL(s.verificationId)});
}));
async function validateProduct(b){const category=str(b.category,"category",100);if(!await col("categories").findOne({name:category}))fail("Category does not exist");const mrp=money(b.mrp||0,"MRP"),price=money(b.price,"price");if(mrp&&price>mrp)fail("Selling price cannot exceed MRP");return {id:ident(b.id||randomUUID()),name:str(b.name,"product name",200),category,brand:str(b.brand,"brand",120,true),price,mrp,costPrice:b.costPrice==null||b.costPrice===""?null:money(b.costPrice,"cost price"),stock:stock(b.stock),description:str(b.description,"description",1500,true),image:httpsUrl(b.image),active:b.active!==false,featured:b.featured===true}}
app.post("/api/admin/products/import",wrap(async(req,res)=>{if(!Array.isArray(req.body)||!req.body.length||req.body.length>1000)fail("Import between 1 and 1,000 products");const rows=[];const ids=new Set();for(const b of req.body){if(ids.has(b.id))fail("Duplicate ID "+b.id);ids.add(b.id);rows.push(await validateProduct(b))}if(await col("products").findOne({id:{$in:rows.map(x=>x.id)}}))fail("An imported ID already exists",409);await col("products").insertMany(rows,{ordered:true});res.status(201).json({count:rows.length})}));
const kinds=new Set(["products","banners","courses","students","orders"]);
async function validate(kind,b,old){if(kind==="products"){const p=await validateProduct(b);if(old&&p.id!==old.id)fail("Product ID cannot be changed");return p}
if(kind==="banners"){const start=cleanDate(b.start),end=cleanDate(b.end),target=str(b.target,"target",150);if(start&&end&&start>end)fail("Invalid banner dates");if(!/^(shop|courses|certificates|verify|product\/[A-Za-z0-9_-]+)$/.test(target))fail("Invalid banner link");return {title:str(b.title,"headline",150),subtitle:str(b.subtitle,"subtitle",450),label:str(b.label,"button label",80),target,image:httpsUrl(b.image),start,end,active:b.active!==false}}
if(kind==="courses")return {name:str(b.name,"course name",150),duration:str(b.duration,"duration",80),description:str(b.description,"description",1500),active:b.active!==false};
if(kind==="students"){const roll=str(b.roll,"roll number",80).toUpperCase(),course=str(b.course,"course",150);if(!await col("courses").findOne({name:course}))fail("Course does not exist");const out={name:str(b.name,"student name",120),roll,course,issueDate:cleanDate(b.issueDate),status:b.status==="revoked"?"revoked":"valid"};if(!out.issueDate)fail("Issue date required");if(!old||b.password){if(typeof b.password!=="string"||b.password.length<8||Buffer.byteLength(b.password)>72)fail("Use a password of 8–72 UTF-8 bytes");out.passwordHash=await bcrypt.hash(b.password,12)}if(!old)out.verificationId=randomUUID();return out}
if(kind==="orders"){if(!old)fail("Create inquiries through checkout");if(!["inquiry","confirmed","shipped","delivered","cancelled"].includes(b.status))fail("Invalid order status");return {status:b.status}}}
app.post("/api/admin/categories",wrap(async(req,res)=>{const name=str(req.body.name,"category",100);await col("categories").insertOne({name});res.status(201).json({ok:true})}));
app.put("/api/admin/categories/:id",wrap(async(req,res)=>{const old=req.params.id,name=str(req.body.name,"category",100);if(!await col("categories").findOne({name:old}))fail("Category not found",404);await col("categories").updateOne({name:old},{$set:{name}});await col("products").updateMany({category:old},{$set:{category:name}});res.json({ok:true})}));
app.delete("/api/admin/categories/:id",wrap(async(req,res)=>{if(await col("products").countDocuments({category:req.params.id}))fail("Reassign products before deleting category");await col("categories").deleteOne({name:req.params.id});res.json({ok:true})}));
app.post("/api/admin/:kind",wrap(async(req,res)=>{const k=req.params.kind;if(!kinds.has(k)||k==="orders")fail("Unsupported collection",404);const body=await validate(k,req.body,null),id=body.id||ident(req.body.id||randomUUID());await col(k).insertOne({...body,id});res.status(201).json({id})}));
app.put("/api/admin/:kind/:id",wrap(async(req,res)=>{const k=req.params.kind;if(!kinds.has(k))fail("Unsupported collection",404);const id=ident(req.params.id),old=await col(k).findOne({id});if(!old)fail("Record not found",404);const body=await validate(k,req.body,old);await col(k).updateOne({id},{$set:body});res.json({ok:true})}));
app.delete("/api/admin/:kind/:id",wrap(async(req,res)=>{const k=req.params.kind;if(!kinds.has(k)||k==="orders")fail("Unsupported operation",404);const id=ident(req.params.id);if(k==="students")await col(k).updateOne({id},{$set:{status:"revoked"}});else await col(k).updateOne({id},{$set:{active:false,archived:true}});res.json({ok:true})}));
// Same-origin deployment: one Node service serves the storefront and its API.
app.use("/api",(_,res)=>res.status(404).json({error:"API route not found"}));
const siteDir=fileURLToPath(new URL("../dist/",import.meta.url));
app.get("/config.js",(_,res)=>res.set("Cache-Control","no-store").type("application/javascript").send('window.AUREA_API="/api";'));
app.get("/assets/demo-certificate.pdf",(_,res)=>res.sendStatus(404));
app.use(express.static(siteDir,{index:"index.html",dotfiles:"deny"}));
app.use((err,req,res,next)=>{if(res.headersSent)return next(err);if(err.code===11000)return res.status(409).json({error:"Duplicate record"});if(err instanceof multer.MulterError)return res.status(400).json({error:"File exceeds upload limit or is invalid"});if(!err.status)console.error("Request failure:",err.name);res.status(err.status||500).json({error:err.status?err.message:"Request failed; contact the administrator"})});
app.listen(Number(env.PORT||3001),"0.0.0.0",()=>console.log("Sahasra Beauty Academy listening"));
