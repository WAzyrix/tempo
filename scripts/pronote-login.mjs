process.env.TZ = "Europe/Paris";
import * as pronote from "@blockshub/pawnote-lts";
import { readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import { createInterface } from "node:readline/promises";
import jsQR from "jsqr";
import { PNG } from "pngjs";

const rl = createInterface({ input: process.stdin, output: process.stdout });

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const secretsFile = join(ROOT, "tempo-secrets.local.json");
const saved = existsSync(secretsFile) ? JSON.parse(readFileSync(secretsFile, "utf8")) : {};
const cfgUrl = (readFileSync(join(ROOT, "web", "config.js"), "utf8").match(/"(https:[^"]+)"/) || [])[1];
const api = (cfgUrl && !cfgUrl.includes("TON-PSEUDO") ? cfgUrl : (await rl.question("URL de ton API : ")).trim()).replace(/\/+$/, "");
const appToken = saved.APP_TOKEN || (await rl.question("Ton APP_TOKEN : ")).trim();
const qrInput = (await rl.question("Glisse ici la capture PNG du QR code Pronote (ou colle son chemin), puis Entrée : ")).trim();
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
