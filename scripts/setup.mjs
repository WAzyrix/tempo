import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { webcrypto as crypto } from "node:crypto";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import readline from "node:readline";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const WORKER = join(ROOT, "worker");
const SECRETS_FILE = join(ROOT, "tempo-secrets.local.json");
const REPO = "WAzyrix/tempo";
const isWin = process.platform === "win32";

const step = (t) => console.log(`\n\x1b[36m▶ ${t}\x1b[0m`);
const ok = (t) => console.log(`\x1b[32m✓ ${t}\x1b[0m`);
const fail = (t) => {
  console.error(`\x1b[31m✗ ${t}\x1b[0m`);
  process.exit(1);
};

function run(cmd, args, { cwd = ROOT, input, quiet = false, inherit = false } = {}) {
  const r = spawnSync(cmd, args, {
    cwd,
    input,
    shell: isWin,
    encoding: "utf8",
    stdio: inherit ? "inherit" : ["pipe", "pipe", "pipe"],
    env: { ...process.env, WRANGLER_SEND_METRICS: "false" },
  });
  if (!inherit && !quiet && r.status !== 0) console.error(r.stdout, r.stderr);
  return r;
}

function askHidden(question) {
  return new Promise((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = (s) => {
      if (s.includes(question)) rl.output.write(s);
    };
    rl.question(question, (a) => {
      rl.close();
      process.stdout.write("\n");
      resolve(a.trim());
    });
  });
}

const b64u = (buf) => Buffer.from(buf).toString("base64url");
const rand = (n) => b64u(crypto.getRandomValues(new Uint8Array(n)));

async function loadSecrets() {
  let s = existsSync(SECRETS_FILE) ? JSON.parse(readFileSync(SECRETS_FILE, "utf8")) : {};
  if (!s.APP_TOKEN) s.APP_TOKEN = rand(24);
  if (!s.SYNC_SECRET) s.SYNC_SECRET = rand(24);
  if (!s.VAPID_PUBLIC || !s.VAPID_PRIVATE) {
    const kp = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign"]);
    s.VAPID_PUBLIC = b64u(await crypto.subtle.exportKey("raw", kp.publicKey));
    s.VAPID_PRIVATE = (await crypto.subtle.exportKey("jwk", kp.privateKey)).d;
  }
  if (!s.GEMINI_API_KEY) s.GEMINI_API_KEY = await askHidden("Colle ta clé Gemini (aistudio.google.com → Get API key), puis Entrée : ");
  if (!s.GITHUB_TOKEN) {
    console.log("Token GitHub fine-grained : github.com/settings/personal-access-tokens/new");
    console.log("  Repository access → Only select → tempo");
    console.log("  Permissions → Actions, Secrets, Pages : Read and write");
    s.GITHUB_TOKEN = await askHidden("Colle le token, puis Entrée : ");
  }
  writeFileSync(SECRETS_FILE, JSON.stringify(s, null, 2));
  return s;
}

async function gh(path, method = "GET", body, token) {
  const res = await fetch(`https://api.github.com/repos/${REPO}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "tempo-setup",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  return { status: res.status, data: text ? JSON.parse(text) : null };
}

async function setGithubSecret(name, value, token) {
  const sodium = (await import("libsodium-wrappers")).default;
  await sodium.ready;
  const { data: key, status } = await gh("/actions/secrets/public-key", "GET", null, token);
  if (status !== 200) fail(`Impossible de lire la clé des secrets GitHub (${status}). Vérifie la permission « Secrets » du token.`);
  const sealed = sodium.crypto_box_seal(sodium.from_string(value), sodium.from_base64(key.key, sodium.base64_variants.ORIGINAL));
  const r = await gh(`/actions/secrets/${name}`, "PUT", { encrypted_value: sodium.to_base64(sealed, sodium.base64_variants.ORIGINAL), key_id: key.key_id }, token);
  if (r.status >= 300) fail(`Secret GitHub ${name} refusé (${r.status})`);
}

async function main() {
  const major = Number(process.versions.node.split(".")[0]);
  if (major < 20) fail(`Node ${process.versions.node} trop vieux, installe Node 22 ou plus (winget install OpenJS.NodeJS.LTS)`);

  step("Installation des dépendances");
  if (run("npm", ["i", "--no-fund", "--no-audit"], { cwd: WORKER }).status !== 0) fail("npm i (worker)");
  if (run("npm", ["i", "--no-fund", "--no-audit"], { cwd: join(ROOT, "scripts") }).status !== 0) fail("npm i (scripts)");
  ok("Dépendances OK");

  step("Connexion à Cloudflare");
  if (run("npx", ["wrangler", "whoami", "--json"], { cwd: WORKER, quiet: true }).status !== 0) {
    console.log("Une page Cloudflare va s'ouvrir dans ton navigateur : connecte-toi et clique sur « Allow ».");
    if (run("npx", ["wrangler", "login"], { cwd: WORKER, inherit: true }).status !== 0) fail("Connexion Cloudflare");
  }
  ok("Connecté à Cloudflare");

  step("Base de données D1");
  const list = () => {
    const r = run("npx", ["wrangler", "d1", "list", "--json"], { cwd: WORKER });
    const jsonStart = r.stdout.indexOf("[");
    return jsonStart >= 0 ? JSON.parse(r.stdout.slice(jsonStart)) : [];
  };
  let db = list().find((d) => d.name === "tempo");
  if (!db) {
    if (run("npx", ["wrangler", "d1", "create", "tempo"], { cwd: WORKER }).status !== 0) fail("Création de la base");
    db = list().find((d) => d.name === "tempo");
  }
  if (!db) fail("Base tempo introuvable après création");
  const tomlPath = join(WORKER, "wrangler.toml");
  writeFileSync(tomlPath, readFileSync(tomlPath, "utf8").replace(/database_id = ".*"/, `database_id = "${db.uuid}"`));
  if (run("npx", ["wrangler", "d1", "execute", "tempo", "--remote", "--file=schema.sql", "-y"], { cwd: WORKER }).status !== 0) fail("Création des tables");
  ok("Base prête");

  step("Secrets");
  const s = await loadSecrets();
  ok(`Secrets gardés dans ${SECRETS_FILE} (jamais envoyé sur GitHub)`);

  step("Déploiement de l'API");
  const dep = run("npx", ["wrangler", "deploy"], { cwd: WORKER });
  if (dep.status !== 0) fail("wrangler deploy");
  const url = (dep.stdout + dep.stderr).match(/https:\/\/tempo-api\.[a-z0-9-]+\.workers\.dev/i)?.[0];
  if (!url) fail("URL du Worker introuvable dans la sortie de deploy");
  const workerSecrets = Object.fromEntries(["APP_TOKEN", "SYNC_SECRET", "VAPID_PUBLIC", "VAPID_PRIVATE", "GEMINI_API_KEY", "GITHUB_TOKEN"].map((k) => [k, s[k]]));
  if (run("npx", ["wrangler", "secret", "bulk"], { cwd: WORKER, input: JSON.stringify(workerSecrets) }).status !== 0) fail("Envoi des secrets au Worker");
  const health = await fetch(`${url}/api/health`).then((r) => r.json()).catch(() => null);
  ok(`API en ligne : ${url}${health && health.ok ? "" : " (pas encore joignable, ça peut prendre 1 min)"}`);

  step("GitHub : secrets + Pages");
  await setGithubSecret("API_URL", url, s.GITHUB_TOKEN);
  await setGithubSecret("SYNC_SECRET", s.SYNC_SECRET, s.GITHUB_TOKEN);
  const pages = await gh("/pages", "POST", { build_type: "workflow" }, s.GITHUB_TOKEN);
  if (pages.status === 409) await gh("/pages", "PUT", { build_type: "workflow" }, s.GITHUB_TOKEN);
  else if (pages.status >= 300) console.log(`  Pages : active-le à la main (Settings → Pages → Source : GitHub Actions), code ${pages.status}`);
  ok("Secrets GitHub et Pages configurés");

  step("Mise à jour de l'appli");
  const cfg = join(ROOT, "web", "config.js");
  writeFileSync(cfg, `window.TEMPO_API = "${url}";\n`);
  run("git", ["add", "web/config.js", "worker/wrangler.toml"]);
  run("git", ["commit", "-m", "Config de déploiement"], { quiet: true });
  if (run("git", ["push"], { inherit: true }).status !== 0) {
    console.log("  Push refusé, relance « git push » toi-même.");
  }
  await gh("/actions/workflows/pages.yml/dispatches", "POST", { ref: "main" }, s.GITHUB_TOKEN);
  ok("Appli en cours de publication");

  console.log(`
\x1b[32m✔ Tout est en place.\x1b[0m

  Appli  : https://wazyrix.github.io/tempo/   (en ligne d'ici 1-2 min)
  API    : ${url}
  Token  : ton APP_TOKEN est dans tempo-secrets.local.json

Prochaine étape : connecter Pronote → node scripts\\pronote-login.mjs
`);
}

main().catch((e) => fail(e.stack || e.message));
