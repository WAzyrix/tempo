import { planWeek, DEFAULT_SETTINGS } from "./planner.js";
import { loadPlannerInput, getSetting, setSetting } from "./db.js";
import { nowLocal, mondayOf, addDays, parseHHMM, hhmm } from "./tz.js";
import { pushAll } from "./push.js";
import { ingestPronote, triggerGithubSync } from "./sync.js";
import { coachMuscu, coachCyber, parseQuickAdd } from "./gemini.js";

const EXTRA_ORIGINS = ["https://oscar.carrefour.com"];
let reqOrigin = "";

function cors(env) {
  const allowed = [env.ALLOWED_ORIGIN, ...EXTRA_ORIGINS];
  return {
    "Access-Control-Allow-Origin": !env.ALLOWED_ORIGIN || env.ALLOWED_ORIGIN === "*" ? "*" : allowed.includes(reqOrigin) ? reqOrigin : env.ALLOWED_ORIGIN,
    Vary: "Origin",
    "Access-Control-Allow-Methods": "GET,POST,PUT,DELETE,OPTIONS",
    "Access-Control-Allow-Headers": "Authorization,Content-Type",
    "Access-Control-Max-Age": "86400",
  };
}

const json = (env, data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json", ...cors(env) } });

function safeEqual(a, b) {
  if (!a || !b || a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

const toMin = (v) => (typeof v === "number" ? v : parseHHMM(v));

async function week(env, date) {
  const monday = mondayOf(date);
  const input = await loadPlannerInput(env, monday);
  input.now = nowLocal();
  const plan = planWeek(input);
  const { results: hw } = await env.DB.prepare("SELECT * FROM assignments WHERE date BETWEEN ? AND ? ORDER BY date").bind(monday, addDays(monday, 7)).all();
  for (const d of plan.days) d.homework = hw.filter((h) => h.date === d.date);
  return plan;
}

async function findItem(env, id) {
  const date = id.slice(0, 10);
  const plan = await week(env, date);
  const day = plan.days.find((d) => d.date === date);
  return { item: day && day.items.find((i) => i.id === id), day };
}

async function handle(req, env) {
  reqOrigin = req.headers.get("Origin") || "";
  const url = new URL(req.url);
  const path = url.pathname.replace(/\/+$/, "");
  const method = req.method;
  if (method === "OPTIONS") return new Response(null, { headers: cors(env) });
  if (path === "/api/health") return json(env, { ok: true });

  const auth = req.headers.get("Authorization") || "";
  const token = auth.replace(/^Bearer\s+/i, "");
  const isSync = path.startsWith("/api/pronote/") && safeEqual(token, env.SYNC_SECRET || "");
  if (!isSync && !safeEqual(token, env.APP_TOKEN || "")) return json(env, { error: "non autorisé" }, 401);

  const body = method === "POST" || method === "PUT" ? await req.json().catch(() => ({})) : {};
  const db = env.DB;

  if (path === "/api/week" && method === "GET") return json(env, await week(env, url.searchParams.get("date") || nowLocal().date));

  if (path === "/api/status" && method === "GET") {
    const [sync, oscar, pa, subs] = await Promise.all([
      getSetting(env, "pronote_last_sync"),
      getSetting(env, "oscar_last_import"),
      getSetting(env, "pronote_auth"),
      db.prepare("SELECT COUNT(*) AS n FROM push_subs").first(),
    ]);
    return json(env, { pronote: { connected: !!(pa && pa.token), lastSync: sync }, carrefour: oscar, push: subs.n, gemini: !!env.GEMINI_API_KEY, now: nowLocal() });
  }

  if (path === "/api/settings") {
    if (method === "GET") return json(env, { ...DEFAULT_SETTINGS, ...(await getSetting(env, "planner", {})) });
    if (method === "PUT") {
      const cur = await getSetting(env, "planner", {});
      const next = { ...cur, ...body };
      await setSetting(env, "planner", next);
      return json(env, { ...DEFAULT_SETTINGS, ...next });
    }
  }

  if (path === "/api/events" && method === "GET") {
    const { results } = await db.prepare("SELECT * FROM events WHERE date IS NULL OR date >= ? ORDER BY date, weekday, start").bind(nowLocal().date).all();
    return json(env, results);
  }
  if (path === "/api/events" && method === "POST") {
    const start = toMin(body.start);
    let end = toMin(body.end);
    if (end <= start) end = start + 60;
    const r = await db
      .prepare("INSERT INTO events (title,category,date,weekday,since,until,start,end,notify,color) VALUES (?,?,?,?,?,?,?,?,?,?)")
      .bind(body.title || "Activité", body.category || "perso", body.date || null, body.weekday ?? null, body.since || null, body.until || null, start, end, body.notify === false ? 0 : 1, body.color || null)
      .run();
    return json(env, { id: r.meta.last_row_id });
  }
  let m = path.match(/^\/api\/events\/(\d+)$/);
  if (m && method === "DELETE") {
    await db.prepare("DELETE FROM events WHERE id = ?").bind(+m[1]).run();
    return json(env, { ok: true });
  }

  if (path === "/api/shifts" && method === "POST") {
    const list = Array.isArray(body) ? body : [body];
    for (const s of list) {
      await db.prepare("INSERT INTO shifts (date,start,end,note,source) VALUES (?,?,?,?,?)").bind(s.date, toMin(s.start), toMin(s.end), s.note || "", s.source || "manual").run();
    }
    return json(env, { ok: true, count: list.length });
  }
  if (path === "/api/shifts/import" && method === "POST") {
    const { from, to, shifts } = body;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(from || "") || !/^\d{4}-\d{2}-\d{2}$/.test(to || "") || !Array.isArray(shifts)) return json(env, { error: "import invalide" }, 400);
    const valid = shifts.filter((s) => /^\d{4}-\d{2}-\d{2}$/.test(s.date) && s.date >= from && s.date <= to && /^\d{1,2}:\d{2}$/.test(s.start) && /^\d{1,2}:\d{2}$/.test(s.end));
    const { results: before } = await db.prepare("SELECT date, start, end FROM shifts WHERE date BETWEEN ? AND ?").bind(from, to).all();
    const key = (s) => `${s.date}|${toMin(s.start)}|${toMin(s.end)}`;
    const oldKeys = new Set(before.map((s) => `${s.date}|${s.start}|${s.end}`));
    const newKeys = new Set(valid.map(key));
    const stmts = [db.prepare("DELETE FROM shifts WHERE date BETWEEN ? AND ?").bind(from, to)];
    for (const s of valid) {
      stmts.push(db.prepare("INSERT INTO shifts (date,start,end,note,source) VALUES (?,?,?,?,?)").bind(s.date, toMin(s.start), toMin(s.end), String(s.note || "").slice(0, 60), "oscar"));
    }
    await db.batch(stmts);
    const added = [...newKeys].filter((k) => !oldKeys.has(k)).length;
    const removed = [...oldKeys].filter((k) => !newKeys.has(k)).length;
    await setSetting(env, "oscar_last_import", { at: Date.now(), count: valid.length, from, to });
    return json(env, { ok: true, count: valid.length, added, removed });
  }
  if (path === "/api/shifts" && method === "GET") {
    const { results } = await db.prepare("SELECT * FROM shifts WHERE date >= ? ORDER BY date, start").bind(addDays(nowLocal().date, -7)).all();
    return json(env, results);
  }
  m = path.match(/^\/api\/shifts\/(\d+)$/);
  if (m && method === "DELETE") {
    await db.prepare("DELETE FROM shifts WHERE id = ?").bind(+m[1]).run();
    return json(env, { ok: true });
  }

  if (path === "/api/trips" && method === "GET") {
    const { results } = await db.prepare("SELECT * FROM trips WHERE end_date >= ? ORDER BY start_date").bind(addDays(nowLocal().date, -1)).all();
    return json(env, results);
  }
  if (path === "/api/trips" && method === "POST") {
    const r = await db
      .prepare("INSERT INTO trips (label,kind,start_date,end_date,equipment) VALUES (?,?,?,?,?)")
      .bind(body.label || "Voyage", body.kind || "voyage", body.start_date, body.end_date || body.start_date, body.equipment ? 1 : 0)
      .run();
    return json(env, { id: r.meta.last_row_id });
  }
  m = path.match(/^\/api\/trips\/(\d+)$/);
  if (m && method === "DELETE") {
    await db.prepare("DELETE FROM trips WHERE id = ?").bind(+m[1]).run();
    return json(env, { ok: true });
  }

  m = path.match(/^\/api\/items\/([^/]+)\/action$/);
  if (m && method === "POST") {
    const id = decodeURIComponent(m[1]);
    const kind = id.split(":")[1];
    if (body.action === "undo") {
      const ov = await db.prepare("SELECT * FROM overrides WHERE id = ?").bind(id).first();
      if (ov && ov.action === "done" && kind === "cyber") {
        const p = JSON.parse(ov.payload || "{}");
        if (p.advance) await db.prepare("UPDATE progress SET value = MAX(0, value - 1) WHERE key = 'cyber'").run();
      }
      await db.prepare("DELETE FROM overrides WHERE id = ?").bind(id).run();
      return json(env, { ok: true });
    }
    if (!["skip", "done", "swap"].includes(body.action)) return json(env, { error: "action inconnue" }, 400);
    const payload = body.payload || {};
    if (body.action === "done" && kind === "cyber" && payload.lesson != null) {
      payload.advance = payload.advance !== false;
      if (payload.advance) {
        await db.prepare("INSERT INTO progress (key, value) VALUES ('cyber', ?) ON CONFLICT(key) DO UPDATE SET value = MAX(value, excluded.value)").bind(payload.lesson + 1).run();
      }
    }
    if (body.action === "done" && (body.rating || body.note)) {
      await db.prepare("INSERT INTO feedback (item_id, kind, rating, note, created_at) VALUES (?,?,?,?,?)").bind(id, kind, body.rating || "", body.note || "", Date.now()).run();
    }
    await db.prepare("INSERT OR REPLACE INTO overrides (id, action, payload, created_at) VALUES (?,?,?,?)").bind(id, body.action, JSON.stringify(payload), Date.now()).run();
    return json(env, { ok: true });
  }

  if (path === "/api/push/key" && method === "GET") return json(env, { key: env.VAPID_PUBLIC || null });
  if (path === "/api/push/subscribe" && method === "POST") {
    const k = body.keys || {};
    if (!body.endpoint || !k.p256dh || !k.auth) return json(env, { error: "abonnement invalide" }, 400);
    await db.prepare("INSERT OR REPLACE INTO push_subs (endpoint,p256dh,auth,created_at) VALUES (?,?,?,?)").bind(body.endpoint, k.p256dh, k.auth, Date.now()).run();
    return json(env, { ok: true });
  }
  if (path === "/api/push/test" && method === "POST") {
    const n = await pushAll(env, { title: "Tempo", body: "Les notifs marchent 👌", url: "./" });
    return json(env, { sent: n });
  }

  if (path === "/api/pronote/auth" && method === "GET" && isSync) return json(env, await getSetting(env, "pronote_auth"));
  if (path === "/api/pronote/auth" && method === "POST") {
    if (!body.token || !body.url || !body.username || !body.deviceUUID) return json(env, { error: "infos Pronote incomplètes" }, 400);
    await setSetting(env, "pronote_auth", { url: body.url, username: body.username, token: body.token, deviceUUID: body.deviceUUID, kind: body.kind ?? 6, navigatorIdentifier: body.navigatorIdentifier || null });
    return json(env, { ok: true });
  }
  if (path === "/api/pronote/ingest" && method === "POST") return json(env, await ingestPronote(env, body));
  if (path === "/api/pronote/error" && method === "POST") {
    const prev = (await getSetting(env, "pronote_last_sync")) || {};
    await setSetting(env, "pronote_last_sync", { ...prev, error: String(body.error || "erreur").slice(0, 300), errorAt: Date.now() });
    if (body.fatal) await pushAll(env, { title: "Pronote déconnecté", body: "Le jeton a expiré, refais la connexion par QR code dans Réglages.", url: "./#reglages" });
    return json(env, { ok: true });
  }
  if (path === "/api/pronote/sync" && method === "POST") return json(env, { triggered: await triggerGithubSync(env) });

  if (path === "/api/ai/coach" && method === "POST") {
    const { item } = await findItem(env, body.id);
    if (!item || !["muscu", "cyber"].includes(item.kind)) return json(env, { error: "rien à coacher ici" }, 400);
    const cacheKey = `${item.id}:${JSON.stringify(item.detail).length}:${item.end - item.start}`;
    if (!body.refresh) {
      const c = await db.prepare("SELECT value FROM ai_cache WHERE key = ?").bind(cacheKey).first();
      if (c) return json(env, JSON.parse(c.value));
    }
    const { results: fb } = await db.prepare("SELECT rating, note FROM feedback WHERE kind = ? ORDER BY created_at DESC LIMIT 6").bind(item.kind).all();
    const settings = { ...DEFAULT_SETTINGS, ...(await getSetting(env, "planner", {})) };
    const out = item.kind === "muscu" ? await coachMuscu(env, item, fb, settings.pullMax) : await coachCyber(env, item, fb);
    await db.prepare("INSERT OR REPLACE INTO ai_cache (key, value, created_at) VALUES (?,?,?)").bind(cacheKey, JSON.stringify(out), Date.now()).run();
    return json(env, out);
  }
  if (path === "/api/ai/quick" && method === "POST") return json(env, await parseQuickAdd(env, String(body.text || "").slice(0, 300), nowLocal()));

  return json(env, { error: "introuvable" }, 404);
}

async function notifyTick(env) {
  const now = nowLocal();
  const settings = { ...DEFAULT_SETTINGS, ...(await getSetting(env, "planner", {})) };
  const plan = await week(env, now.date);
  const today = plan.days.find((d) => d.date === now.date);
  if (!today) return;
  const lead = settings.notifyBefore;
  const due = [];

  const send = async (key, data) => {
    const seen = await env.DB.prepare("SELECT 1 FROM sent WHERE key = ?").bind(key).first();
    if (seen) return;
    await env.DB.prepare("INSERT INTO sent (key, at) VALUES (?, ?)").bind(key, Date.now()).run();
    due.push(data);
  };

  if (now.min >= today.wake && now.min <= today.wake + 5) {
    const plan2 = today.items.filter((i) => ["muscu", "cyber", "revision", "carrefour", "event"].includes(i.kind) && i.status === "todo");
    const ds = today.items.filter((i) => i.kind === "cours" && i.detail && i.detail.test && !i.detail.canceled);
    const parts = plan2.map((i) => `${hhmm(i.start)} ${i.title}`);
    if (ds.length) parts.unshift(`⚠️ DS aujourd'hui : ${ds.map((d) => d.title).join(", ")}`);
    if (parts.length) await send(`brief:${now.date}`, { title: "Ta journée", body: parts.join(" · "), url: "./" });
  }

  for (const it of today.items) {
    if (!it.notify || it.status !== "todo") continue;
    const at = it.start - lead;
    if (now.min >= at && now.min <= at + 4) {
      const label = it.kind === "muscu" && it.detail ? `${it.title} — ${it.detail.title}` : it.kind === "cyber" && it.detail && it.detail.title ? `Cyber — ${it.detail.title}` : it.title;
      await send(`item:${it.id}:${it.start}`, { title: `Dans ${lead} min`, body: `${label} (${it.time})`, url: `./#item=${encodeURIComponent(it.id)}`, tag: it.id });
    }
  }

  const tomorrow = plan.days.find((d) => d.date === addDays(now.date, 1));
  if (today.bed < 1440 && now.min >= today.bed - 20 && now.min <= today.bed - 16) {
    const first = tomorrow ? tomorrow.items.find((i) => i.kind === "cours" && !i.detail?.canceled) : null;
    await send(`bed:${now.date}`, { title: "Bientôt dodo", body: first ? `Demain cours à ${hhmm(first.start)}, réveil ${hhmm(tomorrow.wake)}.` : "Demain réveil tôt.", url: "./" });
  }

  for (const d of due) await pushAll(env, d);
}

async function cron(env) {
  const now = nowLocal();
  const tasks = [notifyTick(env).catch((e) => console.log("notif", e.message))];
  if (now.min % 15 === 0 && now.min >= 6 * 60 && now.min <= 23 * 60) tasks.push(triggerGithubSync(env).catch((e) => console.log("gh", e.message)));
  if (now.min === 4 * 60) tasks.push(env.DB.prepare("DELETE FROM sent WHERE at < ?").bind(Date.now() - 14 * 86400000).run());
  await Promise.all(tasks);
}

export default {
  async fetch(req, env) {
    try {
      return await handle(req, env);
    } catch (e) {
      return json(env, { error: e.message || String(e) }, 500);
    }
  },
  async scheduled(event, env, ctx) {
    ctx.waitUntil(cron(env));
  },
};

