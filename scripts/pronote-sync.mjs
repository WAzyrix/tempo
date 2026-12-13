process.env.TZ = "Europe/Paris";
import * as pronote from "@blockshub/pawnote-lts";

const API = process.env.API_URL.replace(/\/+$/, "");
const SECRET = process.env.SYNC_SECRET;
const TZ = "Europe/Paris";

const call = async (path, method = "GET", body) => {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: { Authorization: `Bearer ${SECRET}`, "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(`${path} → ${res.status} ${await res.text()}`);
  return res.json();
};

const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
const local = (d) => {
  const p = Object.fromEntries(fmt.formatToParts(d).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, min: +p.hour * 60 + +p.minute };
};

const SUBJECTS = [
  [/INFORMATIQUE\s*&?\s*R[EÉ]SEAUX?/i, "Info & Réseaux"],
  [/PHYSIQUE.?CHIMIE/i, "Physique-Chimie"],
  [/MATH[EÉ]MATIQUES?/i, "Maths"],
  [/ENS\.?\s*SP[EÉ]C.*ANGLAIS/i, "Anglais (spé)"],
  [/ANGLAIS/i, "Anglais"],
  [/CULTURE\s+G[EÉ]N/i, "Culture G"],
  [/[EÉ]LECTRONIQUE/i, "Électronique"],
  [/C\.?E\.?J\.?M|[EÉ]CONOMIE/i, "CEJM"],
  [/E\.?P\.?S|SPORT/i, "Sport"],
];
const prettySubject = (raw) => {
  const s = (raw || "Cours").trim();
  for (const [re, name] of SUBJECTS) if (re.test(s)) return name;
  const low = s.toLowerCase();
  return low.charAt(0).toUpperCase() + low.slice(1);
};
const addDays = (date, n) => new Date(Date.UTC(...date.split("-").map((x, i) => (i === 1 ? x - 1 : +x))) + n * 86400000).toISOString().slice(0, 10);

async function main() {
  const auth = await call("/api/pronote/auth");
  if (!auth || !auth.token) {
    console.log("Pronote pas encore connecté, rien à faire.");
    return;
  }

  const session = pronote.createSessionHandle();
  let refresh;
  try {
    refresh = await pronote.loginToken(session, {
      url: auth.url,
      kind: auth.kind ?? pronote.AccountKind.STUDENT,
      username: auth.username,
      token: auth.token,
      deviceUUID: auth.deviceUUID,
      navigatorIdentifier: auth.navigatorIdentifier || undefined,
    });
  } catch (e) {
    const fatal = e instanceof pronote.BadCredentialsError || /credential|token/i.test(e.message);
    await call("/api/pronote/error", "POST", { error: e.message, fatal });
    throw e;
  }
  await call("/api/pronote/auth", "POST", { ...refresh, deviceUUID: auth.deviceUUID });

  const today = local(new Date()).date;
  const from = addDays(today, -1);
  const to = addDays(today, 27);
  const tt = await pronote.timetableFromIntervals(session, new Date(`${from}T00:00:00`), new Date(`${to}T23:59:59`));
  pronote.parseTimetable(session, tt, { withCanceledClasses: true, withPlannedClasses: true, withSuperposedCanceledClasses: false });

  const lessons = tt.classes
    .filter((c) => c.is === "lesson")
    .map((c) => {
      const s = local(c.startDate);
      const e = local(c.endDate);
      return {
        id: `${c.id}-${s.date}-${s.min}`,
        date: s.date,
        start: s.min,
        end: e.date === s.date ? e.min : 1440,
        subject: prettySubject(c.subject ? c.subject.name : "Cours"),
        teacher: (c.teacherNames || []).join(", "),
        room: (c.classrooms || []).join(", "),
        canceled: !!c.canceled,
        status: c.status || "",
        test: !!c.test,
      };
    })
    .filter((l) => l.date >= from && l.date <= to);

  const byDay = {};
  for (const l of lessons) byDay[l.date] = (byDay[l.date] || 0) + 1;
  console.log(`Cours bruts : ${tt.classes.length}, leçons : ${lessons.length}, ids Pronote uniques : ${new Set(tt.classes.map((c) => String(c.id))).size}`);
  console.log("Cours par jour :", Object.entries(byDay).map(([d, n]) => `${d.slice(5)}=${n}`).join(" "));

  let homework = null;
  try {
    const hw = await pronote.assignmentsFromIntervals(session, new Date(`${today}T00:00:00`), new Date(`${to}T23:59:59`));
    homework = hw.map((a) => ({
      id: String(a.id),
      date: local(a.deadline).date,
      subject: a.subject ? prettySubject(a.subject.name) : "",
      description: (a.description || "").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim(),
      done: !!a.done,
    }));
  } catch (e) {
    console.log("Devoirs indisponibles :", e.message);
  }

  const holidays = (session.instance.holidays || []).map((h) => ({ name: h.name, start: local(h.startDate).date, end: local(h.endDate).date }));
  if (session.instance.lastDate) {
    const last = local(session.instance.lastDate).date;
    holidays.push({ name: "Grandes vacances", start: addDays(last, 1), end: addDays(last, 70) });
  }

  if (process.env.SILENT === "true") await call("/api/pronote/ingest", "POST", { from, to, lessons: [], homework: null, holidays: [] });
  const r = await call("/api/pronote/ingest", "POST", { from, to, lessons, homework, holidays });
  console.log(`OK : ${r.lessons} cours, ${r.changes.length} changement(s)`);
  for (const c of r.changes) console.log(" -", c);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
