// Node 22+ source-level handler smoke tests with mocked network clients.
// They are not a live Supabase integration test.
import {stripTypeScriptTypes} from 'node:module';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
const source=readFileSync(new URL('../supabase/functions/sahasra-api/index.ts',import.meta.url),'utf8');
const mockRows=[
 {kind:'settings',id:'store',body:{brand:'Sahasra Beauty Academy',whatsapp:'918247731232'}},
 {kind:'products',id:'p1',body:{id:'p1',name:'Demo product',price:150,costPrice:70,active:true}},
 {kind:'students',id:'s1',body:{id:'s1',name:'Demo Student',roll:'TEST1',course:'Beauty',issueDate:'2026-12-27',status:'valid',verificationId:'test-verify',passwordHash:'private',pdfKey:'private/path.pdf'}}
];
class Query {
 constructor(){this.rows=mockRows;this.single=false}
 select(){return this}
 eq(k,v){this.rows=this.rows.filter(row=>k.startsWith('body->>')?String(row.body[k.slice(7)])===v:row[k]===v);return this}
 order(){return this}
 limit(n){this.rows=this.rows.slice(0,n);return this}
 range(a,b){this.rows=this.rows.slice(a,b+1);return this}
 maybeSingle(){this.single=true;return this}
 then(resolve){return Promise.resolve({data:this.single?this.rows[0]||null:this.rows,error:null}).then(resolve)}
}
globalThis.__testClient={from:()=>new Query(),auth:{getUser:async token=>({data:{user:token==='admin-test'?{id:'admin-uuid'}:null},error:token==='admin-test'?null:{}})}};
globalThis.Deno={env:{get:k=>({SUPABASE_URL:'https://project.example',SUPABASE_SERVICE_ROLE_KEY:'server-only-test',SUPABASE_ANON_KEY:'public-test',PUBLIC_SITE_URL:'https://academy.example',ADMIN_USER_ID:'admin-uuid'}[k])},serve:fn=>{globalThis.__testHandler=fn}};
const mocked=source.replace(/^import .*;$/gm,'').replace('const URL0 =','const createClient=()=>globalThis.__testClient;\nconst URL0 =');
const js=stripTypeScriptTypes(mocked,{mode:'transform'});
await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'));
const request=(path,options={})=>globalThis.__testHandler(new Request('https://project.example/functions/v1/sahasra-api'+path,options));
test('CORS permits configured storefront only',async()=>{
 const allowed=await request('/catalog',{method:'OPTIONS',headers:{origin:'https://academy.example'}});
 assert.equal(allowed.status,204);assert.equal(allowed.headers.get('access-control-allow-origin'),'https://academy.example');
 const denied=await request('/catalog',{headers:{origin:'https://other.example'}});
 assert.equal(denied.status,403);
});
test('public catalog excludes cost and student records',async()=>{
 const r=await request('/catalog');assert.equal(r.status,200);
 const body=await r.json();assert.equal(body.products[0].name,'Demo product');assert.equal(body.products[0].costPrice,undefined);assert.equal(body.students,undefined);
});
test('admin endpoint rejects missing or invalid token',async()=>{
 assert.equal((await request('/admin/data')).status,401);
 assert.equal((await request('/admin/data',{headers:{authorization:'Bearer student-token'}})).status,401);
});
test('authenticated admin metadata excludes student credentials and PDF path',async()=>{
 const r=await request('/admin/data',{headers:{authorization:'Bearer admin-test'}});assert.equal(r.status,200);
 const s=(await r.json()).students[0];assert.equal(s.certificateUploaded,true);assert.equal(s.pdfKey,undefined);assert.equal(s.passwordHash,undefined);
});
test('public certificate verification reveals limited metadata',async()=>{
 const r=await request('/verify/test-verify');assert.equal(r.status,200);assert.deepEqual(await r.json(),{name:'Demo Student',course:'Beauty',issueDate:'2026-12-27',status:'valid'});
 assert.equal((await request('/verify/missing')).status,404);
});
test('certificate download without student session is denied',async()=>assert.equal((await request('/student/download')).status,401));
