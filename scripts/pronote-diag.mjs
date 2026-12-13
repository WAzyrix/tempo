import { readFileSync } from "node:fs";
import { createInterface } from "node:readline/promises";
import jsQR from "jsqr";
import { PNG } from "pngjs";

const rl = createInterface({ input: process.stdin, output: process.stdout });
const p = (process.argv[2] || await rl.question("Glisse la capture PNG du QR code, puis Entrée : ")).trim().replace(/^&\s*/, "").replace(/^['"]|['"]$/g, "");
rl.close();

const png = PNG.sync.read(readFileSync(p));
const code = jsQR(new Uint8ClampedArray(png.data), png.width, png.height);
if (!code) {
  console.log("QR introuvable dans l'image");
  process.exit(1);
}
const qr = JSON.parse(code.data);
console.log("Clés du QR :", Object.keys(qr).join(", "));
console.log("URL du QR  :", qr.url);

const base = qr.url.slice(0, qr.url.lastIndexOf("/"));
const page = qr.url.slice(qr.url.lastIndexOf("/") + 1).split("?")[0];
const target = new URL(`${base}/${page}`);
target.searchParams.set("fd", "1");
target.searchParams.set("login", "true");
const UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 PRONOTE Mobile APP Version/2.0.11";

for (const [label, url] of [["page mobile", target.href], ["infos", `${base}/infoMobileApp.json?id=0D264427-EEFC-4810-A9E9-346942A862A4`]]) {
  try {
    const r = await fetch(url, { redirect: "manual", headers: { "User-Agent": UA, Cookie: "appliMobile=1" } });
    const t = await r.text();
    console.log(`\n[${label}] ${r.status} ${url}`);
    if (r.headers.get("location")) console.log("  redirige vers :", r.headers.get("location"));
    const v = t.match(/PRONOTE ([0-9.]+)/);
    console.log("  version trouvée :", v ? v[1] : "aucune");
    console.log("  'Start(' présent :", t.includes("Start("));
    console.log("  début :", t.replace(/\s+/g, " ").slice(0, 300));
  } catch (e) {
    console.log(`[${label}] erreur :`, e.message);
  }
}
