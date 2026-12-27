import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {MAX_IMAGE_BYTES,MAX_STAMPED_PDF_BYTES,imageType,isLocalImagePath,readBinary} from "../media.mjs";
test("real project WebP is recognized",()=>{const b=readFileSync(new URL("../../dist/assets/sahasra-logo.webp",import.meta.url));assert.equal(imageType(b),"image/webp");assert.ok(b.length<MAX_IMAGE_BYTES)});
test("accept known binary image signatures and reject HTML, PDFs and empty input",()=>{
 assert.equal(imageType(Buffer.from([137,80,78,71,13,10,26,10])),"image/png");
 assert.equal(imageType(Buffer.from([255,216,255,0])),"image/jpeg");
 for(const b of [Buffer.from("<script>alert(1)</script>"),Buffer.from("%PDF-1.7"),Buffer.alloc(0)])assert.equal(imageType(b),"");
});
test("local media links are restricted to public image paths",()=>{
 const id="12345678-1234-1234-1234-123456789abc";
 assert.ok(isLocalImagePath("/api/images/"+id));
 for(const v of ["/api/student/download","/api/admin/data","//evil.example/api/images/"+id,"/api/images/"+id+"?x=1","/api/images/../"+id,null])assert.equal(isLocalImagePath(v),false);
});
test("binary read preserves exact bytes",()=>{
 const original=Buffer.from([255,0,1,2,128]);
 assert.deepEqual(readBinary({value:()=>new Uint8Array(original)}),original);
 assert.deepEqual(readBinary(original),original);
 assert.ok(MAX_STAMPED_PDF_BYTES<16*1024*1024);
});
