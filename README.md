# Tempo

Emploi du temps perso qui fusionne Pronote, le planning Carrefour et tout le reste (muscu, cyber, révisions, animés, temps libre), avec notifs push sur le tél.

- `web/` : l'appli (PWA), hébergée sur GitHub Pages
- `worker/` : l'API sur Cloudflare Workers + base D1 (planning, notifs, Gemini)
- `scripts/` : connexion et synchro Pronote (tournent sur GitHub Actions)

```
GitHub Pages (web)  ──►  Cloudflare Worker (API + D1)  ◄──  GitHub Actions (synchro Pronote)
        ▲                      │  cron chaque minute
        └──── notifs push ◄────┘  + déclenche la synchro toutes les 15 min
```

Les données (cours, shifts, activités) restent dans D1 chez Cloudflare. Le repo peut être public, il ne contient aucune donnée perso.

## Comment le planning se construit

Chaque fois que tu ouvres l'appli ou qu'un truc change, la semaine est recalculée :

1. Bloqué d'office : cours Pronote (annulés = libérés), shifts Carrefour + trajet, tes activités, repas, sommeil.
2. Réveil : 1h30 avant le premier cours, 9h30 sinon. Coucher : 23h15 si cours ou taf tôt le lendemain, minuit sinon.
3. Placé dans les trous, par priorité : animés le soir (mini 1h, jusqu'à 3h si y'a la place), révisions les 3 jours avant un DS, muscu (jours sans taf, pas deux jours d'affilée), cyber (objectif d'heures selon cours / vacances / voyage), révisions légères, et le reste en « Libre ».

Si tu ajoutes une activité de 21h à 23h un dimanche soir avant cours, les animés rétrécissent mais s'arrêtent toujours à 23h. Un samedi soir sans rien le lendemain, ça peut aller jusqu'à minuit.

## Déploiement

Il te faut : Node 22, un compte GitHub, un compte Cloudflare (gratuit), une clé Gemini (gratuite sur aistudio.google.com).

### 1. Repo GitHub

Pousse ce dossier dans un repo **public** `tempo` (public = minutes GitHub Actions illimitées).

### 2. Secrets

```bash
node scripts/gen-secrets.mjs
```

### 3. Cloudflare Worker + D1

```bash
cd worker
npm i
npx wrangler login
npx wrangler d1 create tempo          # copie le database_id dans wrangler.toml
npm run db:init
```

Dans `wrangler.toml`, remplace `TON-PSEUDO` (dans `ALLOWED_ORIGIN` et `GITHUB_REPO`) et ton mail dans `VAPID_SUBJECT`. Ensuite :

```bash
npx wrangler secret put APP_TOKEN
npx wrangler secret put SYNC_SECRET
npx wrangler secret put VAPID_PUBLIC
npx wrangler secret put VAPID_PRIVATE
npx wrangler secret put GEMINI_API_KEY
npx wrangler secret put GITHUB_TOKEN   # token fine-grained : repo tempo, permission "Actions: Read and write"
npm run deploy
```

Note l'URL donnée (`https://tempo-api.xxx.workers.dev`).

### 4. GitHub

- `web/config.js` : mets l'URL du Worker.
- Settings → Pages → Source : **GitHub Actions**.
- Settings → Secrets and variables → Actions : ajoute `API_URL` (URL du Worker) et `SYNC_SECRET`.
- Push → l'appli est en ligne sur `https://TON-PSEUDO.github.io/tempo/`.

### 5. Connexion Pronote (une seule fois)

1. Sur Pronote web (via monlycee.net) : **Mes données → Compte → Connecter un appareil mobile**, choisis un code à 4 chiffres.
2. Fais une capture PNG du QR code.
3. Sur ton PC :

```bash
cd scripts && npm i
node pronote-login.mjs
```

Le script te demande l'URL de l'API, ton `APP_TOKEN`, la capture et le code. Le jeton se renouvelle tout seul à chaque synchro. S'il expire un jour, tu reçois une notif et tu refais cette étape.

### 6. Sur l'iPhone

Ouvre l'appli dans Safari → Partager → **Sur l'écran d'accueil**. Ouvre-la depuis l'icône, entre l'URL de l'API + `APP_TOKEN`, puis Réglages → **Activer sur cet appareil**.

## Carrefour

Le portail Self Emp a une double auth. Pour l'instant les shifts s'ajoutent dans l'appli (formulaire, ou en phrase via Gemini : « samedi taf 9h-17h »). Si la double auth par code temporaire est possible, on peut automatiser la récup plus tard.

## Dev local

```bash
cd worker && npm run db:init:local && npm run dev    # API sur :8787 (secrets dans worker/.dev.vars)
cd web && python3 -m http.server 8080
```
