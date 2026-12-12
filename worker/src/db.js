import { addDays } from "./tz.js";

export async function getSetting(env, key, fallback = null) {
  const row = await env.DB.prepare("SELECT value FROM settings WHERE key = ?").bind(key).first();
  return row ? JSON.parse(row.value) : fallback;
}

export async function setSetting(env, key, value) {
  await env.DB.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)").bind(key, JSON.stringify(value)).run();
}

export async function loadPlannerInput(env, monday) {
  const from = addDays(monday, -4);
  const to = addDays(monday, 8);
  const [lessons, shifts, events, trips, overrides, progress, settings, holidays] = await Promise.all([
    env.DB.prepare("SELECT * FROM lessons WHERE date BETWEEN ? AND ?").bind(from, to).all(),
    env.DB.prepare("SELECT * FROM shifts WHERE date BETWEEN ? AND ?").bind(from, to).all(),
    env.DB.prepare("SELECT * FROM events WHERE date IS NULL OR date BETWEEN ? AND ?").bind(from, to).all(),
    env.DB.prepare("SELECT * FROM trips WHERE end_date >= ? AND start_date <= ?").bind(from, to).all(),
    env.DB.prepare("SELECT * FROM overrides WHERE id BETWEEN ? AND ?").bind(monday, addDays(monday, 7)).all(),
    env.DB.prepare("SELECT * FROM progress").all(),
    getSetting(env, "planner", {}),
    getSetting(env, "holidays", []),
  ]);
  return {
    monday,
    settings,
    holidays,
    lessons: lessons.results.map((l) => ({ ...l, canceled: !!l.canceled, test: !!l.test })),
    shifts: shifts.results,
    events: events.results,
    trips: trips.results,
    overrides: Object.fromEntries(overrides.results.map((o) => [o.id, { action: o.action, payload: o.payload ? JSON.parse(o.payload) : null }])),
    progress: Object.fromEntries(progress.results.map((p) => [p.key, p.value])),
  };
}
