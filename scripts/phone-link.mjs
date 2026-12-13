import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import qrcode from "qrcode-terminal";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const { APP_TOKEN } = JSON.parse(readFileSync(join(ROOT, "tempo-secrets.local.json"), "utf8"));
const link = `https://wazyrix.github.io/tempo/#login=${encodeURIComponent(APP_TOKEN)}`;

console.log("\nScanne ce QR code avec l'appareil photo de ton iPhone :\n");
qrcode.generate(link, { small: true });
console.log("\nNe partage pas ce QR code : il donne accès à ton emploi du temps.\n");
