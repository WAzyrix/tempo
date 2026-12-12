import { webcrypto as crypto } from "node:crypto";

const b64u = (buf) => Buffer.from(buf).toString("base64url");
const rand = (n) => b64u(crypto.getRandomValues(new Uint8Array(n)));

const kp = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
const pub = new Uint8Array(await crypto.subtle.exportKey("raw", kp.publicKey));
const jwk = await crypto.subtle.exportKey("jwk", kp.privateKey);

console.log(`APP_TOKEN      ${rand(24)}`);
console.log(`SYNC_SECRET    ${rand(24)}`);
console.log(`VAPID_PUBLIC   ${b64u(pub)}`);
console.log(`VAPID_PRIVATE  ${jwk.d}`);
console.log("\nGarde ça pour toi : ne le colle ni dans le repo ni dans un chat.");
