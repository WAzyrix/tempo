import { addDays, weekday, daysBetween, hhmm } from "./tz.js";
import { workout, cyberLesson, revisionContent } from "./programs.js";

export const DEFAULT_SETTINGS = {
  wakeBeforeClass: 90,
  wakeFree: 570,
  bedSchoolNight: 1395,
  bedFreeNight: 1440,
  busBefore: 25,
  busAfter: 40,
  carrefourTrip: 20,
  dinner: 1200,
  cyberHours: { cours: 7, vacances: 15, voyage: 2 },
  muscuPerWeek: { cours: 3, vacances: 4, voyage: 3 },
  revisionsPerWeek: { cours: 2, vacances: 0, voyage: 0 },
  animeMin: 60,
  animeMax: 180,
  animeEarliest: 1290,
  animeAfterWork: 90,
  pullMax: 3,
  programStart: "2026-12-14",
  notifyBefore: 10,
};

const SKIP_SUBJECTS = /sport|eps|vie de classe|accompagnement/i;

function subtract(gaps, s, e) {
  const out = [];
  for (const [a, b] of gaps) {
    if (e <= a || s >= b) out.push([a, b]);
    else {
      if (s > a) out.push([a, s]);
      if (e < b) out.push([e, b]);
    }
  }
  return out;
}

function fits(gaps, s, e) {
  return gaps.some(([a, b]) => s >= a && e <= b);
}

function findSlot(gaps, dur, windows, { latest = 1440, step = 15 } = {}) {
  for (const [ws, we] of windows) {
    for (const [a, b] of gaps) {
      const lo = Math.max(a, ws);
      const hi = Math.min(b, we, latest);
      if (hi - lo >= dur) {
        const start = Math.ceil(lo / step) * step;
        if (start + dur <= Math.min(b, we, latest)) return start;
        if (lo + dur <= hi) return lo;
      }
    }
  }
  return null;
}

function dayType(date, ctx) {
  const trip = ctx.trips.find((t) => date >= t.start_date && date <= t.end_date);
  const holiday = ctx.holidays.find((h) => date >= h.start && date <= h.end);
  const wd = weekday(date);
  const lessons = ctx.lessonsByDate[date] || [];
  const live = lessons.filter((l) => !l.canceled);
  const school = live.length > 0 && !holiday;
  let mode = "cours";
  if (trip) mode = "voyage";
  else if (holiday) mode = "vacances";
  return { trip, holiday, school, weekend: wd >= 5, mode, lessons, live };
}

export function planWeek(input) {
  const settings = { ...DEFAULT_SETTINGS, ...(input.settings || {}) };
  const { monday } = input;
  const lessonsByDate = {};
  for (const l of input.lessons || []) (lessonsByDate[l.date] ||= []).push(l);
  for (const k in lessonsByDate) lessonsByDate[k].sort((a, b) => a.start - b.start);
  const ctx = {
    lessonsByDate,
    trips: input.trips || [],
    holidays: input.holidays || [],
  };
  const shiftsByDate = {};
  for (const s of input.shifts || []) (shiftsByDate[s.date] ||= []).push(s);
  const overrides = input.overrides || {};
  const now = input.now || { date: "0000-00-00", min: 0 };
  const progress = input.progress || {};

  const days = [];
  for (let i = 0; i < 7; i++) {
    const date = addDays(monday, i);
    const t = dayType(date, ctx);
    const next = dayType(addDays(date, 1), ctx);
    const shifts = (shiftsByDate[date] || []).sort((a, b) => a.start - b.start);
    const nextShifts = shiftsByDate[addDays(date, 1)] || [];
    const items = [];
    const push = (it) => items.push(it);

    let wake = t.school ? t.live[0].start - settings.wakeBeforeClass : settings.wakeFree;
    if (shifts.length) wake = Math.min(wake, shifts[0].start - settings.carrefourTrip - 45);
    const earlyNext = nextShifts.some((s) => s.start <= 600);
    const bed = next.school || earlyNext ? settings.bedSchoolNight : settings.bedFreeNight;

    let gaps = [[wake + (t.school ? 0 : 45), bed]];
    const permGaps = [];
    let d_lunch = false;

    for (const l of t.lessons) {
      push({
        kind: "cours",
        fixed: true,
        start: l.start,
        end: l.end,
        title: l.subject || "Cours",
        detail: { teacher: l.teacher, room: l.room, status: l.status, test: !!l.test, canceled: !!l.canceled },
        canceled: !!l.canceled,
        test: !!l.test,
      });
    }

    if (t.school) {
      const first = t.live[0].start;
      const last = t.live[t.live.length - 1].end;
      push({ kind: "trajet", fixed: true, start: first - settings.busBefore, end: first, title: "Bus → lycée" });
      push({ kind: "trajet", fixed: true, start: last, end: last + settings.busAfter, title: "Retour lycée" });
      gaps = [[last + settings.busAfter, bed]];
      for (let k = 1; k < t.live.length; k++) {
        const a = t.live[k - 1].end;
        const b = t.live[k].start;
        if (!d_lunch && b - a >= 35 && a < 840 && b > 690) {
          d_lunch = true;
          push({ kind: "repas", fixed: true, start: a, end: b, title: "Cantine" });
        } else if (b - a >= 50) permGaps.push([a, b]);
      }
    }

    for (const s of shifts) {
      const a = s.start - settings.carrefourTrip;
      const b = s.end + settings.carrefourTrip;
      push({ kind: "trajet", fixed: true, start: a, end: s.start, title: "Trajet → Carrefour", notify: true, nid: "go-carrefour" });
      push({ kind: "carrefour", fixed: true, start: s.start, end: s.end, title: "Carrefour Drive", detail: { note: s.note || "" }, ref: s.id });
      push({ kind: "trajet", fixed: true, start: s.end, end: b, title: "Retour Carrefour" });
      gaps = subtract(gaps, a, b);
    }

    for (const ev of input.events || []) {
      const on = ev.date ? ev.date === date : ev.weekday === weekday(date) && (!ev.until || date <= ev.until) && (!ev.since || date >= ev.since);
      if (!on) continue;
      push({ kind: "event", fixed: true, start: ev.start, end: ev.end, title: ev.title, category: ev.category || "perso", notify: !!ev.notify, ref: ev.id, color: ev.color });
      gaps = subtract(gaps, ev.start, ev.end);
    }

    if (!d_lunch) {
      const ls = findSlot(gaps, 45, [[720, 900]]);
      if (ls !== null) {
        push({ kind: "repas", fixed: true, start: ls, end: ls + 45, title: "Déj" });
        gaps = subtract(gaps, ls, ls + 45);
      }
    }
    const lateShift = shifts.find((sh) => sh.end >= settings.dinner && sh.start < settings.dinner + 60);
    const ds = lateShift
      ? findSlot(gaps, 45, [[lateShift.end + settings.carrefourTrip, lateShift.end + settings.carrefourTrip + 60]])
      : findSlot(gaps, 45, [[settings.dinner, settings.dinner + 90]]);
    if (ds !== null) {
      push({ kind: "repas", fixed: true, start: ds, end: ds + 45, title: "Dîner" });
      gaps = subtract(gaps, ds, ds + 45);
    }

    days.push({ date, ...t, shifts, wake, bed, gaps, permGaps, items, flex: [] });
  }

  const modeCount = { cours: 0, vacances: 0, voyage: 0 };
  for (const d of days) modeCount[d.mode]++;
  const share = (obj) => Object.keys(modeCount).reduce((s, m) => s + (obj[m] * modeCount[m]) / 7, 0);
  const cyberTarget = Math.round((share(settings.cyberHours) * 60) / 15) * 15;
  const muscuTarget = Math.round(share(settings.muscuPerWeek));
  const revTarget = Math.round(share(settings.revisionsPerWeek));

  const place = (d, kind, dur, windows, extra = {}, opts = {}) => {
    const s = findSlot(d.gaps, dur, windows, opts);
    if (s === null) return null;
    const it = { kind, start: s, end: s + dur, ...extra };
    d.items.push(it);
    d.flex.push(it);
    d.gaps = subtract(d.gaps, s, s + dur);
    return it;
  };

  for (const d of days) {
    const end = d.bed >= 1440 ? d.bed : d.bed - 15;
    const lastWork = d.shifts.reduce((m, sh) => Math.max(m, sh.end), 0);
    d.animeFrom = Math.max(settings.animeEarliest, lastWork >= 1080 ? lastWork + settings.animeAfterWork : 0);
    let len = Math.min(settings.animeMin, end - d.animeFrom);
    if (!fits(d.gaps, end - len, end)) {
      const g = d.gaps.find(([a, b]) => a < end && b >= end);
      len = g ? Math.floor((end - Math.max(g[0], d.animeFrom)) / 15) * 15 : 0;
    }
    if (len >= 30) {
      const it = { kind: "anime", start: end - len, end, title: lastWork >= 1080 ? "Animés / jeux" : "Animés" };
      d.items.push(it);
      d.flex.push(it);
      d.gaps = subtract(d.gaps, it.start, it.end);
      d.animeEvening = it;
    }
    if (lastWork >= 1080) {
      d.protected = d.gaps.filter(([a]) => a >= lastWork);
      d.gaps = d.gaps.filter(([a]) => a < lastWork);
    }
  }

  const allLessons = Object.values(lessonsByDate).flat();
  const tests = allLessons.filter((l) => l.test && !l.canceled);
  for (const test of tests) {
    for (const back of [1, 2, 3]) {
      const date = addDays(test.date, -back);
      const d = days.find((x) => x.date === date);
      if (!d) continue;
      if (d.flex.some((f) => f.kind === "revision" && f.subject === test.subject)) continue;
      const extra = { title: `Révision DS ${test.subject}`, subject: test.subject, test: true, testDate: test.date, notify: true };
      const windows = d.school || d.weekend || d.mode !== "cours" ? [[1020, 1200], [600, 1020], [1245, 1320]] : [[1020, 1200]];
      if (!place(d, "revision", back === 1 ? 60 : 45, windows, extra, { latest: 1350 })) {
        const pg = d.permGaps.find(([a, b]) => b - a >= 50);
        if (pg) {
          const it = { kind: "revision", start: pg[0] + 5, end: pg[0] + 50, ...extra, title: `Révision DS ${test.subject} (en perm)` };
          d.items.push(it);
          d.flex.push(it);
          d.permGaps = d.permGaps.filter((g) => g !== pg);
        }
      }
    }
  }

  for (const d of days) d.early = d.school && d.live[d.live.length - 1].end <= 840;
  const muscuWin = (d) => (d.early ? [[930, 1110], [1110, 1170]] : d.school ? [[990, 1170], [1290, 1320]] : [[630, 750], [960, 1170]]);
  const scored = days
    .map((d, i) => ({ d, i, score: (d.shifts.length ? -5 : 0) + d.gaps.reduce((s, [a, b]) => s + (b - a), 0) / 60 }))
    .sort((a, b) => b.score - a.score);
  const chosen = [];
  for (const pass of [2, 1, 0]) {
    for (const c of scored) {
      if (chosen.length >= muscuTarget) break;
      if (chosen.some((x) => x.i === c.i)) continue;
      if (chosen.some((x) => Math.abs(x.i - c.i) < pass)) continue;
      if (findSlot(c.d.gaps, 40, muscuWin(c.d)) === null) continue;
      chosen.push(c);
    }
  }
  chosen.sort((a, b) => a.i - b.i);
  for (const c of chosen) place(c.d, "muscu", 40, muscuWin(c.d), { title: "Muscu", notify: true });

  let cyberLeft = cyberTarget;
  const cyberWin = (d) => (d.early ? [[840, 1080], [1245, 1335]] : d.school ? [[1050, 1200], [1245, 1335]] : [[600, 750], [840, 1080], [1245, 1335]]);
  const freeMin = (d) => d.gaps.reduce((s, [x, y]) => s + y - x, 0) - (d.shifts.length ? 600 : 0);
  const maxPerDay = (d) => (d.mode === "vacances" ? 2 : 1);
  for (let round = 0; round < 3 && cyberLeft > 0; round++) {
    const order = [...days].sort((a, b) => freeMin(b) - freeMin(a));
    for (const d of order) {
      if (cyberLeft <= 0) break;
      if (d.flex.filter((f) => f.kind === "cyber").length >= maxPerDay(d)) continue;
      const want = d.mode === "vacances" || d.weekend ? 120 : 90;
      for (const dur of [want, 90, 60, 45]) {
        if (dur > cyberLeft + 30) continue;
        const real = Math.min(dur, Math.max(45, cyberLeft));
        if (place(d, "cyber", real, cyberWin(d), { title: "Cyber / info", notify: true }, { latest: 1350 })) {
          cyberLeft -= real;
          break;
        }
      }
    }
  }

  const subjects = [...new Set(allLessons.filter((l) => !l.canceled && l.subject && !SKIP_SUBJECTS.test(l.subject)).map((l) => l.subject))].sort();
  const weekIdx = Math.floor(daysBetween(settings.programStart, monday) / 7);
  let revPlaced = 0;
  if (subjects.length) {
    for (const d of days.filter((x) => x.school)) {
      if (revPlaced >= revTarget) break;
      if (d.flex.some((f) => f.kind === "revision")) continue;
      const subject = subjects[(Math.abs(weekIdx) * 2 + revPlaced) % subjects.length];
      const extra = { title: `Révision ${subject}`, subject, test: false, notify: true, swappable: true };
      const pg = d.permGaps[0];
      if (pg) {
        const it = { kind: "revision", start: pg[0] + 5, end: pg[0] + 35, ...extra, title: `Révision ${subject} (en perm)` };
        d.items.push(it);
        d.flex.push(it);
        revPlaced++;
      } else if (place(d, "revision", 30, [[1020, 1200], [1245, 1320]], extra)) revPlaced++;
    }
  }

  for (const d of days) {
    if (d.protected) d.gaps = [...d.gaps, ...d.protected].sort((x, y) => x[0] - y[0]);
    if (d.animeEvening) {
      const a = d.animeEvening;
      const room = d.gaps.find(([, b]) => b === a.start);
      if (room) {
        const extend = Math.min(settings.animeMax - (a.end - a.start), room[1] - room[0], a.start - d.animeFrom);
        if (extend >= 15) {
          const ext = Math.floor(extend / 15) * 15;
          d.gaps = subtract(d.gaps, a.start - ext, a.start);
          a.start -= ext;
        }
      }
    }
    for (const [a, b] of d.gaps) {
      if (b - a >= 30) d.items.push({ kind: "libre", start: a, end: b, title: "Libre — jeux / sortir" });
    }
  }

  const progStartWeek = Math.max(0, weekIdx);
  let cyberPtr = progress.cyber || 0;
  const out = [];
  let muscuSlot = progStartWeek * 3;
  for (const d of days) {
    const counters = {};
    d.items.sort((a, b) => a.start - b.start || (a.fixed ? -1 : 1));
    const items = [];
    for (const it of d.items) {
      const n = (counters[it.kind] = (counters[it.kind] || 0) + 1);
      const id = `${d.date}:${it.kind}:${n}`;
      const ov = overrides[id];
      const past = d.date < now.date || (d.date === now.date && it.end <= now.min);
      const item = {
        id,
        kind: it.kind,
        title: it.title,
        start: it.start,
        end: it.end,
        time: `${hhmm(it.start)}–${hhmm(it.end)}`,
        fixed: !!it.fixed,
        notify: !!it.notify,
        nid: it.nid,
        status: ov ? ov.action : it.canceled ? "canceled" : past ? "past" : "todo",
        ref: it.ref,
        category: it.category,
        color: it.color,
        detail: it.detail,
        swappable: it.kind === "revision",
      };
      if (ov && ov.action === "swap") {
        item.kind = ov.payload.kind;
        item.title = ov.payload.title;
        item.swappedFrom = it.title;
        item.status = "todo";
        item.notify = false;
      }
      if (item.kind === "muscu" && !(ov && ov.action === "swap")) {
        item.detail = workout({ slot: muscuSlot++, week: progStartWeek, pullMax: settings.pullMax, travel: d.mode === "voyage" && !(d.trip && d.trip.equipment) });
      }
      if (it.kind === "cyber" && !(ov && ov.action === "swap")) {
        if (ov && ov.action === "done" && ov.payload && ov.payload.lesson != null) item.detail = cyberLesson(ov.payload.lesson);
        else if (item.status === "skip") item.detail = null;
        else if (past && !ov) item.detail = { missed: true };
        else item.detail = cyberLesson(cyberPtr++);
      }
      if (it.kind === "revision" && !(ov && ov.action === "swap")) {
        item.detail = { ...revisionContent(it.subject, it.test), subject: it.subject, testDate: it.testDate };
      }
      items.push(item);
    }
    out.push({
      date: d.date,
      mode: d.mode,
      school: d.school,
      weekend: d.weekend,
      holiday: d.holiday ? d.holiday.name : null,
      trip: d.trip ? { label: d.trip.label, kind: d.trip.kind } : null,
      wake: d.wake,
      bed: d.bed,
      items,
    });
  }
  return { monday, targets: { cyberMinutes: cyberTarget, cyberPlanned: cyberTarget - Math.max(0, cyberLeft), muscu: muscuTarget, revisions: revTarget }, days: out };
}
