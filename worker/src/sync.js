import { addDays, nowLocal, hhmm } from "./tz.js";
import { setSetting } from "./db.js";
import { pushAll } from "./push.js";

export async function ingestPronote(env, payload) {
  const today = nowLocal().date;
  const { from, to, lessons, homework, holidays } = payload;
  if (!from || !to || !Array.isArray(lessons)) throw new Error("payload invalide");

  if (Array.isArray(holidays) && holidays.length) await setSetting(env, "holidays", holidays);

  const { results: old } = await env.DB.prepare("SELECT * FROM lessons WHERE date BETWEEN ? AND ?").bind(from, to).all();
  const oldById = Object.fromEntries(old.map((l) => [l.id, l]));
  const changes = [];
  const horizon = addDays(today, 7);
  for (const l of lessons) {
    if (l.date > horizon || l.date < today) continue;
    const o = oldById[l.id];
    const when = `${l.date.slice(8, 10)}/${l.date.slice(5, 7)} à ${hhmm(l.start)}`;
    if (!o) {
      if (old.length && l.test) changes.push(`Nouveau DS : ${l.subject} le ${when}`);
      continue;
    }
    if (l.canceled && !o.canceled) changes.push(`Cours annulé : ${l.subject} le ${when}${l.status ? ` (${l.status})` : ""}`);
    else if (!l.canceled && o.canceled) changes.push(`Cours rétabli : ${l.subject} le ${when}`);
    if (l.test && !o.test) changes.push(`Nouveau DS : ${l.subject} le ${when}`);
    if (l.room && o.room && l.room !== o.room) changes.push(`Salle changée : ${l.subject} le ${when} → ${l.room}`);
    if (l.start !== o.start || l.date !== o.date) changes.push(`Cours déplacé : ${l.subject} → ${when}`);
  }

  const stmts = [env.DB.prepare("DELETE FROM lessons WHERE date BETWEEN ? AND ?").bind(from, to)];
  for (const l of lessons) {
    stmts.push(
      env.DB.prepare("INSERT OR REPLACE INTO lessons (id,date,start,end,subject,teacher,room,canceled,status,test) VALUES (?,?,?,?,?,?,?,?,?,?)").bind(
        String(l.id), l.date, l.start, l.end, l.subject || "Cours", l.teacher || "", l.room || "", l.canceled ? 1 : 0, l.status || "", l.test ? 1 : 0
      )
    );
  }
  if (Array.isArray(homework)) {
    stmts.push(env.DB.prepare("DELETE FROM assignments"));
    for (const a of homework) {
      stmts.push(
        env.DB.prepare("INSERT OR REPLACE INTO assignments (id,date,subject,description,done) VALUES (?,?,?,?,?)").bind(String(a.id), a.date, a.subject || "", a.description || "", a.done ? 1 : 0)
      );
    }
  }
  await env.DB.batch(stmts);
  await setSetting(env, "pronote_last_sync", { at: Date.now(), lessons: lessons.length, error: null });

  for (const c of changes) {
    const key = `pronote:${c}`;
    const seen = await env.DB.prepare("SELECT 1 FROM sent WHERE key = ?").bind(key).first();
    if (seen) continue;
    await env.DB.prepare("INSERT INTO sent (key, at) VALUES (?, ?)").bind(key, Date.now()).run();
    await pushAll(env, { title: "Pronote", body: c, url: "./" });
  }
  return { lessons: lessons.length, changes };
}

export async function triggerGithubSync(env) {
  if (!env.GITHUB_TOKEN || !env.GITHUB_REPO) return false;
  const res = await fetch(`https://api.github.com/repos/${env.GITHUB_REPO}/actions/workflows/pronote-sync.yml/dispatches`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.GITHUB_TOKEN}`,
      Accept: "application/vnd.github+json",
      "User-Agent": "tempo-worker",
      "X-GitHub-Api-Version": "2022-11-28",
    },
    body: JSON.stringify({ ref: env.GITHUB_BRANCH || "main" }),
  });
  return res.status === 204;
}
