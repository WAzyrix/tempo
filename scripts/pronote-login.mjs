import * as pronote from "pawnote";
import { readFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { createInterface } from "node:readline/promises";
import jsQR from "jsqr";
import { PNG } from "pngjs";

const rl = createInterface({ input: process.stdin, output: process.stdout });

const api = (await rl.question("URL de ton API (ex : https://tempo-api.TON-PSEUDO.workers.dev) : ")).trim().replace(/\/+$/, "");
const appToken = (await rl.question("Ton APP_TOKEN : ")).trim();
const qrInput = (await rl.question("Chemin de la capture PNG du QR code Pronote (ou colle le JSON du QR) : ")).trim();
const pin = (await rl.question("Code à 4 chiffres choisi dans Pronote : ")).trim();
rl.close();

let qr;
if (qrInput.startsWith("{")) {
  qr = JSON.parse(qrInput);
} else {
  const png = PNG.sync.read(readFileSync(qrInput.replace(/^['"]|['"]$/g, "")));
  const code = jsQR(new Uint8ClampedArray(png.data), png.width, png.height);
  if (!code) {
    console.error("QR code pas trouvé dans l'image. Recadre la capture sur le QR et réessaie.");
    process.exit(1);
  }
  qr = JSON.parse(code.data);
}

const deviceUUID = randomUUID();
const session = pronote.createSessionHandle();
const refresh = await pronote.loginQrCode(session, { deviceUUID, pin, qr });
console.log(`Connecté à Pronote en tant que ${session.user.name}`);

const res = await fetch(`${api}/api/pronote/auth`, {
  method: "POST",
  headers: { Authorization: `Bearer ${appToken}`, "Content-Type": "application/json" },
  body: JSON.stringify({ ...refresh, deviceUUID }),
});
if (!res.ok) {
  console.error("L'API a refusé :", res.status, await res.text());
  process.exit(1);
}
console.log("Jeton enregistré. Lance la synchro depuis l'onglet Actions de GitHub (ou attends 15 min).");
