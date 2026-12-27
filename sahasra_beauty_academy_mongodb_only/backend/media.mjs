export const MAX_IMAGE_BYTES=1024*1024;
export const MAX_STAMPED_PDF_BYTES=12*1024*1024;
export function imageType(b){
 if(b.length>=12&&b.subarray(0,4).toString("ascii")==="RIFF"&&b.subarray(8,12).toString("ascii")==="WEBP")return "image/webp";
 if(b.length>=8&&b.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))return "image/png";
 if(b.length>=3&&b[0]===255&&b[1]===216&&b[2]===255)return "image/jpeg";
 return "";
}
export function isLocalImagePath(v){
 return typeof v==="string"&&/^\/api\/images\/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(v);
}
// Default MongoDB BSON decoding returns Binary; also tolerate Buffer promotion.
export function readBinary(value){
 return Buffer.isBuffer(value)?value:Buffer.from(value.value());
}
