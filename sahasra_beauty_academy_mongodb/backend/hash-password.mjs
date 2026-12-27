import bcrypt from "bcryptjs";
import {readFileSync} from "node:fs";
const p=readFileSync(0,"utf8").trim();if(p.length<12||Buffer.byteLength(p)>72)throw Error("Password must be 12–72 UTF-8 bytes.");
console.log(await bcrypt.hash(p,12));
