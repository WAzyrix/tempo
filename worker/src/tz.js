const TZ = "Europe/Paris";

const fmt = new Intl.DateTimeFormat("en-CA", {
  timeZone: TZ,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export function toLocal(d) {
  const parts = Object.fromEntries(fmt.formatToParts(new Date(d)).map((p) => [p.type, p.value]));
  return {
    date: `${parts.year}-${parts.month}-${parts.day}`,
    min: Number(parts.hour) * 60 + Number(parts.minute),
  };
}

export function nowLocal() {
  return toLocal(Date.now());
}

function offsetMinutes(utcMs) {
  const l = toLocal(utcMs);
  const asUtc = Date.UTC(...l.date.split("-").map((x, i) => (i === 1 ? x - 1 : +x)), 0, l.min);
  return Math.round((asUtc - Math.floor(utcMs / 60000) * 60000) / 60000);
}

export function localToUtcMs(date, min) {
  const [y, m, d] = date.split("-").map(Number);
  const guess = Date.UTC(y, m - 1, d, 0, min);
  const off = offsetMinutes(guess - 60 * 60000);
  let ms = guess - off * 60000;
  const off2 = offsetMinutes(ms);
  if (off2 !== off) ms = guess - off2 * 60000;
  return ms;
}

export function addDays(date, n) {
  const [y, m, d] = date.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return t.toISOString().slice(0, 10);
}

export function weekday(date) {
  const [y, m, d] = date.split("-").map(Number);
  return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
}

export function mondayOf(date) {
  return addDays(date, -weekday(date));
}

export function daysBetween(a, b) {
  const pa = a.split("-").map(Number);
  const pb = b.split("-").map(Number);
  return Math.round((Date.UTC(pb[0], pb[1] - 1, pb[2]) - Date.UTC(pa[0], pa[1] - 1, pa[2])) / 86400000);
}

export function hhmm(min) {
  const h = Math.floor(min / 60) % 24;
  const m = min % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function parseHHMM(s) {
  const [h, m] = String(s).split(":").map(Number);
  return h * 60 + (m || 0);
}
