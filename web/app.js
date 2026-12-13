const API = (localStorage.getItem("tempo_api") || window.TEMPO_API || "").replace(/\/+$/, "");
let TOKEN = localStorage.getItem("tempo_token") || "";

const KIND_LABEL = {
  cours: "Cours", carrefour: "Carrefour", trajet: "Trajet", repas: "Repas", muscu: "Muscu",
  cyber: "Cyber", revision: "Révision", anime: "Animés", libre: "Libre", event: "Activité",
};
const MODE_LABEL = { cours: "Période de cours", vacances: "Vacances", voyage: "En voyage" };
const JOURS = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"];
const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const MINOR = new Set(["trajet", "repas"]);
const SWAPS = [
  { kind: "libre", title: "Jeux" },
  { kind: "anime", title: "Animés" },
  { kind: "libre", title: "Sortie" },
  { kind: "libre", title: "Libre" },
];

const $ = (s, el = document) => el.querySelector(s);
const view = $("#view");
const state = { tab: "today", weekDate: null, plan: null, status: null, settings: null, loading: false };

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const hhmm = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const toMin = (s) => { const [h, m] = s.split(":").map(Number); return h * 60 + (m || 0); };
const pad = (n) => String(n).padStart(2, "0");

function localNow() {
  const d = new Date();
  return { date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, min: d.getHours() * 60 + d.getMinutes() };
}
function addDays(date, n) {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
function weekdayIdx(date) {
  const [y, m, d] = date.split("-").map(Number);
  return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
}
function longDate(date) {
  const [, m, d] = date.split("-").map(Number);
  return `${JOURS[weekdayIdx(date)]} ${d} ${MOIS[m - 1]}`;
}
function shortDate(date) {
  const [, m, d] = date.split("-").map(Number);
  return `${d}/${pad(m)}`;
}
function dur(min) {
  const h = Math.floor(min / 60), m = min % 60;
  return h ? `${h}h${m ? pad(m) : ""}` : `${m} min`;
}

function toast(msg) {
  const t = $("#toast");
  t.textContent = msg;
  t.classList.add("on");
  clearTimeout(toast._t);
  toast._t = setTimeout(() => t.classList.remove("on"), 2600);
}

async function api(path, opts = {}) {
  const res = await fetch(`${API}${path}`, {
    method: opts.method || "GET",
    headers: { Authorization: `Bearer ${TOKEN}`, "Content-Type": "application/json" },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401) {
    TOKEN = "";
    localStorage.removeItem("tempo_token");
    renderLogin("Token refusé, remets-le.");
    throw new Error("401");
  }
  if (!res.ok) throw new Error(data.error || `Erreur ${res.status}`);
  return data;
}

async function load(date) {
  state.loading = true;
  const [plan, status] = await Promise.all([api(`/api/week?date=${date || localNow().date}`), api("/api/status").catch(() => null)]);
  state.plan = plan;
  state.status = status;
  state.loading = false;
}

function currentDay() {
  if (!state.plan) return null;
  return state.plan.days.find((d) => d.date === localNow().date) || null;
}

function setHeader(eyebrow, title, chips = []) {
  $("#topEyebrow").textContent = eyebrow;
  $("#topTitle").textContent = title;
  $("#topChips").innerHTML = chips.map((c) => `<span class="chip ${c.cls || ""}">${esc(c.t)}</span>`).join("");
}

function dayChips(day) {
  const chips = [];
  if (!day) return chips;
  chips.push({ t: day.trip ? `✈︎ ${day.trip.label}` : day.weekend && day.mode === "cours" ? "Week-end" : MODE_LABEL[day.mode] });
  if (day.holiday) chips.push({ t: day.holiday });
  const ds = day.items.filter((i) => i.kind === "cours" && i.detail && i.detail.test && !i.detail.canceled);
  if (ds.length) chips.push({ t: `DS ${ds.map((d) => d.title).join(", ")}`, cls: "hot" });
  return chips;
}

function itemMeta(it) {
  const d = it.detail || {};
  if (it.kind === "cours") return [d.room, d.teacher, d.canceled ? d.status || "Annulé" : d.status].filter(Boolean).join(" · ");
  if (it.kind === "muscu") return d.title || "";
  if (it.kind === "cyber") return d.missed ? "Session manquée" : d.title ? `${d.module} — ${d.title}` : "";
  if (it.kind === "revision") return d.testDate ? `DS le ${shortDate(d.testDate)}` : "Révision légère — échangeable";
  if (it.swappedFrom) return `à la place de ${it.swappedFrom}`;
  if (it.kind === "event") return it.category || "";
  if (it.kind === "anime" || it.kind === "libre") return dur(it.end - it.start);
  return "";
}

function itemTag(it) {
  if (it.status === "done") return `<span class="tag done">Fait</span>`;
  if (it.status === "skip") return `<span class="tag">Sauté</span>`;
  if (it.status === "canceled" || (it.detail && it.detail.canceled)) return `<span class="tag">Annulé</span>`;
  if (it.kind === "cours" && it.detail && it.detail.test) return `<span class="tag ds">DS</span>`;
  if (it.kind === "revision" && it.detail && it.detail.testDate) return `<span class="tag ds">DS</span>`;
  return "";
}

function itemRow(it, nowMin, isToday) {
  const minor = MINOR.has(it.kind);
  const current = isToday && it.start <= nowMin && nowMin < it.end && !minor;
  const cls = [`it`, `k-${it.kind}`, minor ? "minor" : "", current ? "current" : "", `is-${it.status}`].join(" ");
  return `<div class="${cls}" data-id="${esc(it.id)}">
    <div class="t"><b>${hhmm(it.start)}</b>${hhmm(it.end)}</div>
    <div class="main"><div class="name">${esc(it.title)}</div>${!minor && itemMeta(it) ? `<div class="meta">${esc(itemMeta(it))}</div>` : ""}</div>
    ${itemTag(it)}
  </div>`;
}

function goalsHtml(plan) {
  const items = plan.days.flatMap((d) => d.items);
  const cyberDone = items.filter((i) => i.kind === "cyber" && i.status === "done").reduce((s, i) => s + i.end - i.start, 0);
  const cyberPlan = items.filter((i) => i.kind === "cyber" && i.status !== "skip").reduce((s, i) => s + i.end - i.start, 0);
  const muscu = items.filter((i) => i.kind === "muscu");
  const rev = items.filter((i) => i.kind === "revision");
  const g = (k, v, l, pct) => `<div class="goal k-${k}"><div class="v">${v}</div><div class="l">${l}</div><div class="bar"><i style="width:${Math.min(100, pct)}%"></i></div></div>`;
  return `<div class="goals">
    ${g("cyber", `${(cyberDone / 60).toFixed(1).replace(".0", "")}/${(cyberPlan / 60).toFixed(1).replace(".0", "")} h`, "Cyber / info", cyberPlan ? (cyberDone / cyberPlan) * 100 : 0)}
    ${g("muscu", `${muscu.filter((i) => i.status === "done").length}/${muscu.length}`, "Séances muscu", muscu.length ? (muscu.filter((i) => i.status === "done").length / muscu.length) * 100 : 0)}
    ${g("revision", `${rev.filter((i) => i.status === "done").length}/${rev.length}`, "Révisions", rev.length ? (rev.filter((i) => i.status === "done").length / rev.length) * 100 : 0)}
  </div>`;
}

function renderToday() {
  const now = localNow();
  const day = currentDay();
  setHeader(longDate(now.date), "Aujourd'hui", dayChips(day));
  if (!day) {
    view.innerHTML = `<div class="empty">Rien pour aujourd'hui.</div>`;
    return;
  }
  const visible = day.items;
  const flex = visible.filter((i) => !MINOR.has(i.kind) && i.status !== "skip");
  const cur = flex.find((i) => i.start <= now.min && now.min < i.end);
  const next = flex.find((i) => i.start > now.min);
  let nowCard = "";
  if (cur) {
    const pct = ((now.min - cur.start) / (cur.end - cur.start)) * 100;
    nowCard = `<div class="now k-${cur.kind}" data-id="${esc(cur.id)}">
      <div class="lbl">En ce moment · ${KIND_LABEL[cur.kind] || ""}</div>
      <div class="ttl">${esc(cur.title)}</div>
      <div class="sub">${esc(itemMeta(cur) || cur.time)} · encore ${dur(cur.end - now.min)}</div>
      <div class="bar"><i style="width:${pct}%"></i></div>
      ${next ? `<div class="next">Ensuite : ${hhmm(next.start)} ${esc(next.title)}</div>` : ""}
    </div>`;
  } else if (next) {
    nowCard = `<div class="now k-${next.kind}" data-id="${esc(next.id)}">
      <div class="lbl">Prochain · dans ${dur(next.start - now.min)}</div>
      <div class="ttl">${esc(next.title)}</div>
      <div class="sub">${esc(next.time)}${itemMeta(next) ? " · " + esc(itemMeta(next)) : ""}</div>
    </div>`;
  } else {
    nowCard = `<div class="now"><div class="lbl">Journée terminée</div><div class="ttl">Repos 😴</div><div class="sub">Coucher prévu ${hhmm(day.bed)}</div></div>`;
  }

  const tomorrow = state.plan.days.find((d) => d.date === addDays(now.date, 1));
  const tomorrowHtml = tomorrow
    ? `<div class="card"><div class="section-title" style="margin-top:0">Demain · ${JOURS[weekdayIdx(tomorrow.date)]}</div>
        <div class="hint">Réveil ${hhmm(tomorrow.wake)}${tomorrow.items.find((i) => i.kind === "cours") ? ` · premier cours ${hhmm(tomorrow.items.find((i) => i.kind === "cours" && !(i.detail && i.detail.canceled))?.start ?? 0)}` : ""}</div>
        <div style="margin-top:8px">${tomorrow.items.filter((i) => ["muscu", "cyber", "revision", "carrefour", "event"].includes(i.kind)).map((i) => miniRow(i)).join("") || `<div class="hint">Rien de spécial.</div>`}</div></div>`
    : "";

  const hw = (day.homework || []).concat(tomorrow ? tomorrow.homework || [] : []);
  const hwHtml = hw.length
    ? `<div class="card"><div class="section-title" style="margin-top:0">Devoirs</div><div class="hw">${hw
        .map((h) => `<div style="${h.done ? "opacity:.45;text-decoration:line-through" : ""}"><b>${esc(h.subject)}</b>${esc(h.description).slice(0, 160)} <small class="hint">pour ${shortDate(h.date)}</small></div>`)
        .join("")}</div></div>`
    : "";

  view.innerHTML = `<div class="grid2">
    <div class="stack">${nowCard}
      <div><div class="section-title">Programme</div><div class="timeline">${visible.map((i) => itemRow(i, now.min, true)).join("")}</div></div>
    </div>
    <div class="stack">
      <div><div class="section-title">Cette semaine</div>${goalsHtml(state.plan)}</div>
      ${hwHtml}${tomorrowHtml}
    </div>
  </div>`;
}

function miniRow(i) {
  return `<div class="mini k-${i.kind} is-${i.status}" data-id="${esc(i.id)}" title="${esc(i.time)}"><span class="dot"></span><span class="tm">${hhmm(i.start)}<small>${hhmm(i.end)}</small></span><span class="nm">${esc(i.title)}</span></div>`;
}

function dayTag(d) {
  if (d.trip) return "✈︎ " + d.trip.label;
  if (d.holiday) return d.holiday;
  const work = d.items.some((i) => i.kind === "carrefour");
  const ds = d.items.some((i) => i.kind === "cours" && i.detail && i.detail.test && !i.detail.canceled);
  return [d.school ? "cours" : "", work ? "taf" : "", ds ? "DS" : ""].filter(Boolean).join(" · ");
}

function renderWeek() {
  const plan = state.plan;
  const now = localNow();
  const today = now.date;
  const first = plan.days[0].date, last = plan.days[6].date;
  setHeader(`Du ${shortDate(first)} au ${shortDate(last)}`, "Semaine", [{ t: MODE_LABEL[plan.days[2].mode] }]);
  const nav = `<div class="weeknav">
      <button class="btn sm" data-week="-7">←</button>
      <button class="btn sm ghost" data-week="0">Cette semaine</button>
      <button class="btn sm" data-week="7">→</button>
    </div>`;
  const goals = `<div style="margin-bottom:14px">${goalsHtml(plan)}</div>`;

  if (innerWidth < 900) {
    let idx = plan.days.findIndex((d) => d.date === state.weekSel);
    if (idx < 0) idx = Math.max(0, plan.days.findIndex((d) => d.date === today));
    const d = plan.days[idx];
    state.weekSel = d.date;
    const chips = plan.days
      .map((x, i) => {
        const flag = x.items.some((it) => it.kind === "cours" && it.detail && it.detail.test && !it.detail.canceled) ? "ds" : x.items.some((it) => it.kind === "carrefour") ? "work" : "";
        return `<button class="daychip ${i === idx ? "on" : ""} ${x.date === today ? "today" : ""}" data-daysel="${x.date}"><span>${JOURS[weekdayIdx(x.date)].slice(0, 1).toUpperCase()}</span><b>${Number(x.date.slice(8))}</b>${flag ? `<i class="flag ${flag}"></i>` : ""}</button>`;
      })
      .join("");
    view.innerHTML = `${nav}${goals}
      <div class="daychips">${chips}</div>
      <div class="dayhead"><h3>${longDate(d.date)}</h3><span class="chip">${esc(dayTag(d) || "libre")}</span></div>
      <div class="timeline">${d.items.map((i) => itemRow(i, now.min, d.date === today)).join("")}</div>`;
    return;
  }

  view.innerHTML = `${nav}${goals}
    <div class="weekgrid">${plan.days
      .map((d) => `<div class="daycol ${d.date === today ? "today" : ""}">
        <h3>${JOURS[weekdayIdx(d.date)].slice(0, 3)}. ${shortDate(d.date)} <small>${esc(dayTag(d))}</small></h3>
        ${d.items.filter((i) => !MINOR.has(i.kind) && i.kind !== "libre").map(miniRow).join("")}
      </div>`)
      .join("")}</div>`;
}

function findItem(id) {
  for (const d of state.plan.days) {
    const it = d.items.find((i) => i.id === id);
    if (it) return { it, day: d };
  }
  return null;
}

function openSheet(html) {
  const sh = $("#sheet");
  sh.innerHTML = `<div class="grab"></div><button class="close" aria-label="Fermer">✕</button>${html}`;
  $(".close", sh).onclick = closeSheet;
  sh.classList.add("on");
  $("#sheetBg").classList.add("on");
  sh.scrollTop = 0;
}
function closeSheet() {
  $("#sheet").classList.remove("on");
  $("#sheetBg").classList.remove("on");
  if (location.hash.startsWith("#item=")) history.replaceState(null, "", location.pathname);
}

function workoutHtml(w) {
  if (!w || !w.items) return "";
  return `<div class="block"><h4>${esc(w.title)}${w.deload ? " · semaine légère" : ""}</h4>
    ${w.intro ? `<div class="hint" style="margin-bottom:8px">${esc(w.intro)}</div>` : ""}
    <div class="hint" style="margin-bottom:6px">🔥 ${esc(w.warmup)}</div>
    ${w.items.map((e) => `<div class="ex"><div class="n">${esc(e.name)}</div><div class="s">${e.sets} × ${esc(e.reps)}</div><div class="c">Repos ${e.rest} s${e.cue ? " · " + esc(e.cue) : ""}${e.note ? " · " + esc(e.note) : ""}</div></div>`).join("")}
    <div class="hint" style="margin-top:8px">🧘 ${esc(w.cooldown)}</div>
    ${w.tip ? `<div class="hint" style="margin-top:8px">💡 ${esc(w.tip)}</div>` : ""}
  </div>`;
}

function cyberHtml(d) {
  if (!d || d.missed) return `<div class="block"><div class="hint">Session passée sans être cochée. La leçon reste en attente pour la prochaine session.</div></div>`;
  return `<div class="block"><h4>${esc(d.module)} · leçon ${d.index + 1}/${d.total}</h4>
    <div style="font-weight:700;font-size:17px">${esc(d.title)}</div>
    <div class="hint" style="margin-top:4px">🎯 ${esc(d.goal)}</div>
    <div class="hint" style="margin-top:4px">📚 ${esc(d.res)}</div></div>`;
}

function aiCyberHtml(a) {
  return `<div class="block"><h4>Coach Gemini</h4>
    ${a.why ? `<div class="hint" style="margin-bottom:8px">${esc(a.why)}</div>` : ""}
    ${a.concepts && a.concepts.length ? `<div style="font-weight:600;margin:6px 0 4px">À comprendre</div><ul class="steps">${a.concepts.map((c) => `<li>${esc(c)}</li>`).join("")}</ul>` : ""}
    ${a.plan && a.plan.length ? `<div style="font-weight:600;margin:10px 0 4px">Déroulé</div><ul class="steps">${a.plan.map((p) => `<li><b>${p.min} min</b> — ${esc(p.step)}</li>`).join("")}</ul>` : ""}
    ${a.commands && a.commands.length ? `<div style="font-weight:600;margin:10px 0 4px">Commandes</div>${a.commands.map((c) => `<code class="cmd">${esc(c.cmd)}</code><div class="hint">${esc(c.what)}</div>`).join("")}` : ""}
    ${a.quiz && a.quiz.length ? `<div style="font-weight:600;margin:10px 0 4px">Quiz</div>${a.quiz.map((q) => `<details><summary>${esc(q.q)}</summary><div class="hint" style="margin-top:6px">${esc(q.a)}</div></details>`).join("")}` : ""}
    ${a.next ? `<div class="hint" style="margin-top:10px">➡️ ${esc(a.next)}</div>` : ""}
  </div>`;
}

function openItem(id) {
  const f = findItem(id);
  if (!f) return;
  const { it, day } = f;
  const d = it.detail || {};
  const flexible = ["muscu", "cyber", "revision", "anime", "libre"].includes(it.kind) || it.swappedFrom;
  const changed = ["done", "skip"].includes(it.status) || it.swappedFrom;
  let body = "";

  if (it.kind === "cours") {
    body += `<div class="block">${[d.teacher && `👤 ${esc(d.teacher)}`, d.room && `📍 ${esc(d.room)}`, d.test && "📝 Devoir surveillé", d.canceled && `❌ ${esc(d.status || "Cours annulé")}`, !d.canceled && d.status && `ℹ️ ${esc(d.status)}`].filter(Boolean).join("<br>") || "Rien de spécial."}</div>`;
  }
  if (it.kind === "muscu" && !it.swappedFrom) body += `<div id="aiZone">${workoutHtml(d)}</div>`;
  if (it.kind === "cyber" && !it.swappedFrom) body += cyberHtml(d) + `<div id="aiZone"></div>`;
  if (it.kind === "revision" && !it.swappedFrom) body += `<div class="block"><h4>${esc(d.title || "Révision")}</h4><ul class="steps">${(d.steps || []).map((s) => `<li>${esc(s)}</li>`).join("")}</ul></div>`;
  if (it.kind === "carrefour") body += `<div class="block">Drive Carrefour Claye-Souilly · ${dur(it.end - it.start)}${d.note ? `<br>${esc(d.note)}` : ""}</div>`;

  let actions = "";
  if (changed) actions = `<button class="btn" data-act="undo">↩︎ Annuler (${it.status === "done" ? "fait" : it.status === "skip" ? "sauté" : "échangé"})</button>`;
  else if (it.kind === "muscu") {
    actions = `<div class="hint" style="width:100%">Séance faite ? Dis comment c'était :</div>
      <button class="btn good" data-act="done" data-rating="trop facile">😎 Trop facile</button>
      <button class="btn good" data-act="done" data-rating="ok">💪 OK</button>
      <button class="btn good" data-act="done" data-rating="trop dur">🥵 Trop dur</button>
      <button class="btn ghost" data-act="skip">Sauter</button>`;
    if (state.status && state.status.gemini) actions += `<button class="btn" data-act="coach">✨ Adapter avec Gemini</button>`;
  } else if (it.kind === "cyber" && !d.missed) {
    actions = `<button class="btn good" data-act="done" data-advance="1">✅ Leçon terminée</button>
      <button class="btn" data-act="done" data-advance="0">⏳ Pas fini, je reprends</button>
      <button class="btn ghost" data-act="skip">Sauter</button>`;
    if (state.status && state.status.gemini) actions += `<button class="btn" data-act="coach">✨ Prépare ma session</button>`;
  } else if (it.kind === "revision") {
    actions = `<button class="btn good" data-act="done">✅ Fait</button>
      <div class="hint" style="width:100%;margin-top:4px">Échanger contre :</div>
      ${SWAPS.map((s, i) => `<button class="btn sm" data-act="swap" data-swap="${i}">${esc(s.title)}</button>`).join("")}
      <button class="btn ghost sm" data-act="skip">Juste sauter</button>`;
  } else if (flexible) {
    actions = `<button class="btn ghost" data-act="skip">Masquer ce créneau</button>`;
  }
  if (it.kind === "event" && it.ref) actions += `<button class="btn warn" data-act="del-event">Supprimer l'activité</button>`;
  if (it.kind === "carrefour" && it.ref) actions += `<button class="btn warn" data-act="del-shift">Supprimer ce shift</button>`;

  openSheet(`<h2>${esc(it.title)}</h2>
    <div class="sub">${longDate(day.date)} · ${it.time} · ${dur(it.end - it.start)}${it.swappedFrom ? ` · à la place de « ${esc(it.swappedFrom)} »` : ""}</div>
    ${body}
    <div class="row" id="sheetActions">${actions}</div>`);

  $("#sheetActions").onclick = async (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    const act = b.dataset.act;
    try {
      if (act === "coach") {
        const zone = $("#aiZone");
        zone.innerHTML = `<div class="block"><span class="loader"></span>Gemini prépare ta séance…</div>`;
        const a = await api("/api/ai/coach", { method: "POST", body: { id: it.id } });
        zone.innerHTML = it.kind === "muscu" ? workoutHtml({ ...d, ...a, items: a.items || d.items }) : aiCyberHtml(a);
        return;
      }
      if (act === "del-event") {
        await api(`/api/events/${it.ref}`, { method: "DELETE" });
        toast(it.category === "perso" || !it.category ? "Activité supprimée" : "Supprimé");
      } else if (act === "del-shift") {
        await api(`/api/shifts/${it.ref}`, { method: "DELETE" });
        toast("Shift supprimé");
      } else {
        const body = { action: act };
        if (act === "done" && it.kind === "cyber") body.payload = { lesson: d.index, advance: b.dataset.advance === "1" };
        if (b.dataset.rating) body.rating = b.dataset.rating;
        if (act === "swap") body.payload = SWAPS[+b.dataset.swap];
        await api(`/api/items/${encodeURIComponent(it.id)}/action`, { method: "POST", body });
        toast(act === "done" ? "Bien joué 👊" : act === "skip" ? "Ok, ça saute" : act === "swap" ? "Échangé" : "Annulé");
      }
      closeSheet();
      await refresh();
    } catch (err) {
      if (err.message !== "401") toast(err.message);
    }
  };
}

async function renderAdd() {
  setHeader("Ajouter", "Nouveau truc");
  const now = localNow();
  const gem = state.status && state.status.gemini;
  view.innerHTML = `<div class="grid2"><div class="stack">
    ${gem ? `<div class="card"><div class="section-title" style="margin-top:0">Écris-le comme tu le dis</div>
      <div class="quick"><input id="qText" placeholder="ex : demain foot avec les potes de 15h à 18h"><button class="btn primary" id="qGo">OK</button></div>
      <div id="qOut" style="margin-top:10px"></div></div>` : ""}
    <div class="card">
      <div class="row" style="justify-content:space-between;margin-bottom:12px">
        <div class="seg" id="addSeg"><button data-f="event" class="on">Activité</button><button data-f="shift">Carrefour</button><button data-f="trip">Voyage</button></div>
      </div>
      <div id="addForm"></div>
    </div></div>
    <div class="stack" id="addLists"><div class="card"><span class="loader"></span></div></div></div>`;

  const forms = {
    event: `<form class="form" id="f">
      <label class="f full">Titre<input name="title" required placeholder="Foot, ciné, rdv…"></label>
      <label class="f">Catégorie<select name="category"><option>perso</option><option>sortie</option><option>sport</option><option>jeux</option><option>rdv</option><option>ecole</option></select></label>
      <label class="f">Répétition<select name="repeat"><option value="once">Une fois</option><option value="weekly">Chaque semaine</option></select></label>
      <label class="f">Date<input type="date" name="date" value="${now.date}" required></label>
      <label class="f">&nbsp;<span class="check"><input type="checkbox" name="notify" checked> Notif ${state.settings ? state.settings.notifyBefore : 10} min avant</span></label>
      <label class="f">Début<input type="time" name="start" value="18:00" required></label>
      <label class="f">Fin<input type="time" name="end" value="19:00" required></label>
      <div class="full row"><button class="btn primary">Ajouter</button><span class="hint">Le reste de la journée se recale tout seul autour.</span></div></form>`,
    shift: `<form class="form" id="f">
      <label class="f">Date<input type="date" name="date" value="${now.date}" required></label>
      <label class="f">Note<input name="note" placeholder="optionnel"></label>
      <label class="f">Début<input type="time" name="start" value="15:00" required></label>
      <label class="f">Fin<input type="time" name="end" value="20:00" required></label>
      <div class="full row"><button class="btn primary">Ajouter le shift</button><button type="button" class="btn" id="dupWeek">+ même horaire la semaine d'après</button></div></form>`,
    trip: `<form class="form" id="f">
      <label class="f full">Nom<input name="label" required placeholder="Chez les grands-parents, Espagne…"></label>
      <label class="f">Du<input type="date" name="start_date" value="${now.date}" required></label>
      <label class="f">Au<input type="date" name="end_date" value="${addDays(now.date, 3)}" required></label>
      <label class="f full"><span class="check"><input type="checkbox" name="equipment"> J'ai mon matos de muscu là-bas</span></label>
      <div class="full row"><button class="btn primary">Ajouter</button><span class="hint">Mode voyage : moins de cyber, séances sans matos.</span></div></form>`,
  };

  let cur = "event";
  const showForm = () => {
    $("#addForm").innerHTML = forms[cur];
    $("#f").onsubmit = async (e) => {
      e.preventDefault();
      const fd = Object.fromEntries(new FormData(e.target));
      try {
        if (cur === "event") {
          const body = { title: fd.title, category: fd.category, start: fd.start, end: fd.end, notify: !!fd.notify };
          if (fd.repeat === "weekly") { body.weekday = weekdayIdx(fd.date); body.since = fd.date; } else body.date = fd.date;
          await api("/api/events", { method: "POST", body });
        } else if (cur === "shift") {
          await api("/api/shifts", { method: "POST", body: { date: fd.date, start: fd.start, end: fd.end, note: fd.note } });
        } else {
          await api("/api/trips", { method: "POST", body: { label: fd.label, start_date: fd.start_date, end_date: fd.end_date, equipment: !!fd.equipment } });
        }
        toast("Ajouté, planning recalé ✓");
        await refresh(false);
        renderAdd();
      } catch (err) { toast(err.message); }
    };
    const dup = $("#dupWeek");
    if (dup) dup.onclick = () => { const i = $("#f [name=date]"); i.value = addDays(i.value, 7); toast(`Date passée au ${shortDate(i.value)}`); };
  };
  $("#addSeg").onclick = (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    cur = b.dataset.f;
    [...$("#addSeg").children].forEach((x) => x.classList.toggle("on", x === b));
    showForm();
  };
  showForm();

  if (gem) {
    const go = async () => {
      const text = $("#qText").value.trim();
      if (!text) return;
      $("#qOut").innerHTML = `<span class="loader"></span>Gemini réfléchit…`;
      try {
        const p = await api("/api/ai/quick", { method: "POST", body: { text } });
        if (p.question) { $("#qOut").innerHTML = `<div class="hint">🤔 ${esc(p.question)}</div>`; return; }
        const what = p.type === "shift" ? "Shift Carrefour" : p.type === "trip" ? "Voyage" : "Activité";
        const when = p.type === "trip" ? `du ${shortDate(p.date)} au ${shortDate(p.end_date || p.date)}` : `${longDate(p.date)} · ${p.start}–${p.end}`;
        $("#qOut").innerHTML = `<div class="list"><div class="li"><div><b>${esc(p.title)}</b><br><small>${what} · ${when}</small></div><button class="btn primary sm" id="qOk">Valider</button></div></div>`;
        $("#qOk").onclick = async () => {
          if (p.type === "shift") await api("/api/shifts", { method: "POST", body: { date: p.date, start: p.start, end: p.end } });
          else if (p.type === "trip") await api("/api/trips", { method: "POST", body: { label: p.title, start_date: p.date, end_date: p.end_date || p.date, equipment: !!p.equipment } });
          else await api("/api/events", { method: "POST", body: { title: p.title, category: p.category, date: p.date, start: p.start, end: p.end, notify: true } });
          toast("Ajouté, planning recalé ✓");
          await refresh(false);
          renderAdd();
        };
      } catch (err) { $("#qOut").innerHTML = `<div class="hint">${esc(err.message)}</div>`; }
    };
    $("#qGo").onclick = go;
    $("#qText").onkeydown = (e) => { if (e.key === "Enter") go(); };
  }

  const [events, shifts, trips] = await Promise.all([api("/api/events"), api("/api/shifts"), api("/api/trips")]);
  const recur = (e) => (e.date ? longDate(e.date) : `chaque ${JOURS[e.weekday]}`);
  $("#addLists").innerHTML = `
    <div class="card"><div class="section-title" style="margin-top:0">Shifts Carrefour à venir</div><div class="list">${
      shifts.filter((s) => s.date >= now.date).map((s) => `<div class="li"><div>${longDate(s.date)}<br><small>${hhmm(s.start)}–${hhmm(s.end)}${s.note ? " · " + esc(s.note) : ""}</small></div><button class="btn sm warn" data-del="shifts/${s.id}">✕</button></div>`).join("") || `<div class="hint">Aucun.</div>`
    }</div></div>
    <div class="card"><div class="section-title" style="margin-top:0">Tes activités</div><div class="list">${
      events.map((e) => `<div class="li"><div>${esc(e.title)}<br><small>${recur(e)} · ${hhmm(e.start)}–${hhmm(e.end)}</small></div><button class="btn sm warn" data-del="events/${e.id}">✕</button></div>`).join("") || `<div class="hint">Aucune.</div>`
    }</div></div>
    <div class="card"><div class="section-title" style="margin-top:0">Voyages</div><div class="list">${
      trips.map((t) => `<div class="li"><div>${esc(t.label)}<br><small>${shortDate(t.start_date)} → ${shortDate(t.end_date)}${t.equipment ? " · avec matos" : ""}</small></div><button class="btn sm warn" data-del="trips/${t.id}">✕</button></div>`).join("") || `<div class="hint">Aucun.</div>`
    }</div></div>`;
  $("#addLists").onclick = async (e) => {
    const b = e.target.closest("[data-del]");
    if (!b) return;
    await api(`/api/${b.dataset.del}`, { method: "DELETE" });
    toast("Supprimé");
    await refresh(false);
    renderAdd();
  };
}

function urlB64ToUint8Array(b64) {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}

async function enablePush() {
  if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
    toast("Sur iPhone : ajoute d'abord l'appli à l'écran d'accueil (Partager → Sur l'écran d'accueil)");
    return;
  }
  const perm = await Notification.requestPermission();
  if (perm !== "granted") { toast("Notifs refusées"); return; }
  const { key } = await api("/api/push/key");
  if (!key) { toast("Clé VAPID manquante côté API"); return; }
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlB64ToUint8Array(key) });
  await api("/api/push/subscribe", { method: "POST", body: sub.toJSON() });
  await api("/api/push/test", { method: "POST" });
  toast("Notifs activées, test envoyé");
}

async function renderSettings() {
  setHeader("Réglages", "Réglages");
  const s = state.settings || (state.settings = await api("/api/settings"));
  const st = state.status || {};
  const p = st.pronote || {};
  const last = p.lastSync && p.lastSync.at ? new Date(p.lastSync.at).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" }) : "jamais";
  const num = (name, label, val, step = 1) => `<label class="f">${label}<input type="number" step="${step}" name="${name}" value="${val}"></label>`;
  const time = (name, label, val) => `<label class="f">${label}<input type="time" name="${name}" value="${hhmm(val)}"></label>`;

  view.innerHTML = `<div class="grid2"><div class="stack">
    <div class="card"><div class="section-title" style="margin-top:0">Planning</div>
      <form class="form" id="sf">
        ${num("wakeBeforeClass", "Réveil avant le 1er cours (min)", s.wakeBeforeClass)}
        ${time("wakeFree", "Réveil week-end / vacances", s.wakeFree)}
        ${time("bedSchoolNight", "Coucher veille de cours", s.bedSchoolNight)}
        ${time("bedFreeNight", "Coucher sinon (max 00:00)", Math.min(s.bedFreeNight, 1439))}
        ${num("cyberCours", "Cyber / semaine en cours (h)", s.cyberHours.cours, 0.5)}
        ${num("cyberVac", "Cyber / semaine en vacances (h)", s.cyberHours.vacances, 0.5)}
        ${num("cyberVoy", "Cyber / semaine en voyage (h)", s.cyberHours.voyage, 0.5)}
        ${num("muscuCours", "Séances muscu / sem (cours)", s.muscuPerWeek.cours)}
        ${num("muscuVac", "Séances muscu / sem (vacances)", s.muscuPerWeek.vacances)}
        ${num("revCours", "Révisions légères / sem", s.revisionsPerWeek.cours)}
        ${time("animeEarliest", "Animés pas avant", s.animeEarliest ?? 1290)}
        ${num("animeAfterWork", "Après le taf, animés/jeux au plus tôt (min après la fin)", s.animeAfterWork ?? 90, 15)}
        ${num("animeMin", "Animés le soir mini (min)", s.animeMin, 15)}
        ${num("animeMax", "Animés le soir maxi (min)", s.animeMax, 15)}
        ${num("pullMax", "Tractions max d'affilée", s.pullMax)}
        ${num("notifyBefore", "Notif avant (min)", s.notifyBefore)}
        ${num("carrefourTrip", "Trajet Carrefour (min)", s.carrefourTrip)}
        ${time("dinner", "Heure du dîner", s.dinner)}
        <div class="full"><button class="btn primary">Enregistrer</button></div>
      </form></div>
  </div><div class="stack">
    <div class="card"><div class="section-title" style="margin-top:0">Notifications</div>
      <div class="hint">${st.push ? `${st.push} appareil(s) abonné(s).` : "Aucun appareil abonné."} Sur iPhone, ouvre Tempo depuis l'écran d'accueil avant d'activer.</div>
      <div class="row" style="margin-top:10px"><button class="btn primary" id="pushBtn">Activer sur cet appareil</button></div></div>
    <div class="card"><div class="section-title" style="margin-top:0">Pronote</div>
      <div class="hint">${p.connected ? "✅ Connecté" : "❌ Pas connecté"} · dernière synchro : ${last}${p.lastSync && p.lastSync.error ? `<br>⚠️ ${esc(p.lastSync.error)}` : ""}</div>
      <div class="row" style="margin-top:10px"><button class="btn" id="syncBtn">Synchroniser maintenant</button></div>
      ${p.connected ? "" : `<div class="hint" style="margin-top:10px">Pour connecter : sur Pronote web, <code>Mes données → Compte → Connecter un appareil mobile</code>, choisis un code à 4 chiffres, fais une capture PNG du QR code, puis lance <code>node scripts/pronote-login.mjs</code> sur ton PC.</div>`}</div>
    <div class="card"><div class="section-title" style="margin-top:0">Carrefour</div>
      <div class="hint">${st.carrefour ? `Dernier import : ${new Date(st.carrefour.at).toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" })} · ${st.carrefour.count} shift(s)` : "Aucun import pour l'instant."}</div>
      <div class="hint" style="margin-top:8px">Bouton « Envoyer à Tempo » : copie le code, crée un favori dans Safari (n'importe quelle page → Partager → Ajouter un signet), puis modifie ce signet et remplace son adresse par le code. Ensuite, sur Self Emp → Ma feuille d'heures → vue Mois, ouvre tes signets et touche « Envoyer à Tempo ».</div>
      <div class="row" style="margin-top:10px"><button class="btn primary" id="copyBm">Copier le code du bouton</button></div>
      <div class="hint" style="margin-top:8px">Le code contient ton token : ne le partage pas.</div></div>
    <div class="card"><div class="section-title" style="margin-top:0">Gemini</div>
      <div class="hint">${st.gemini ? "✅ Branché : coach muscu, préparation des sessions cyber, ajout en langage naturel." : "❌ Pas de clé. Ajoute <code>GEMINI_API_KEY</code> dans les secrets du Worker."}</div></div>
    <div class="card"><div class="section-title" style="margin-top:0">Connexion</div>
      <div class="hint">API : <code>${esc(API)}</code></div>
      <div class="row" style="margin-top:10px"><button class="btn" id="copyTok">Copier mon token</button><button class="btn warn" id="logout">Se déconnecter</button></div>
      <div class="hint" style="margin-top:8px">Sur iPhone, l'appli ajoutée à l'écran d'accueil peut redemander le token : copie-le ici dans Safari et colle-le dans l'appli.</div></div>
  </div></div>`;

  $("#sf").onsubmit = async (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    const n = (k) => Number(f[k]);
    const body = {
      wakeBeforeClass: n("wakeBeforeClass"), wakeFree: toMin(f.wakeFree), bedSchoolNight: toMin(f.bedSchoolNight),
      bedFreeNight: toMin(f.bedFreeNight) === 1439 || toMin(f.bedFreeNight) < 120 ? 1440 : toMin(f.bedFreeNight),
      cyberHours: { cours: n("cyberCours"), vacances: n("cyberVac"), voyage: n("cyberVoy") },
      muscuPerWeek: { ...s.muscuPerWeek, cours: n("muscuCours"), vacances: n("muscuVac") },
      revisionsPerWeek: { ...s.revisionsPerWeek, cours: n("revCours") },
      animeEarliest: toMin(f.animeEarliest), animeAfterWork: n("animeAfterWork"),
      animeMin: n("animeMin"), animeMax: n("animeMax"), pullMax: n("pullMax"), notifyBefore: n("notifyBefore"),
      carrefourTrip: n("carrefourTrip"), dinner: toMin(f.dinner),
    };
    state.settings = await api("/api/settings", { method: "PUT", body });
    toast("Enregistré, planning recalculé");
    await refresh(false);
  };
  $("#pushBtn").onclick = () => enablePush().catch((e) => toast(e.message));
  $("#syncBtn").onclick = async () => {
    const r = await api("/api/pronote/sync", { method: "POST" });
    toast(r.triggered ? "Synchro lancée, ça arrive dans ~1 min" : "Synchro GitHub pas configurée");
  };
  $("#copyBm").onclick = () => navigator.clipboard.writeText(oscarBookmarklet()).then(() => toast("Code copié")).catch(() => toast("Copie impossible"));
  $("#copyTok").onclick = () => navigator.clipboard.writeText(TOKEN).then(() => toast("Token copié")).catch(() => toast("Copie impossible"));
  $("#logout").onclick = () => { localStorage.removeItem("tempo_token"); location.reload(); };
}

function oscarBookmarklet() {
  const src = `(async()=>{const API=${JSON.stringify(API)},TOK=${JSON.stringify(TOKEN)};
const re=/^(lun|mar|mer|jeu|ven|sam|dim)\\.?\\s*(\\d{1,2})$/i,n=e=>(e.innerText||e.textContent||"").replace(/\\s+/g," ").trim();
if(!/my-planning/.test(location.pathname)){alert("Tempo : va dans Ma feuille d'heures (Tout voir), vue Mois, puis réappuie sur le favori.");return}
const hs=[...document.querySelectorAll("body *")].filter(e=>re.test(n(e))&&![...e.children].some(c=>re.test(n(c))));
if(!hs.length){alert("Tempo : planning introuvable. Tourne le tél en paysage et réessaie.");return}
const m=location.pathname.match(/(\\d{4}-\\d{2}-\\d{2})\\/(\\d{4}-\\d{2}-\\d{2})/);let d=m?new Date(m[1]+"T12:00:00"):new Date();d.setDate(d.getDate()-7);
const p=x=>String(x).padStart(2,"0"),cols=hs.map(e=>{const r=e.getBoundingClientRect(),day=+n(e).match(re)[2];while(d.getDate()!==day)d.setDate(d.getDate()+1);const iso=d.getFullYear()+"-"+p(d.getMonth()+1)+"-"+p(d.getDate());d.setDate(d.getDate()+1);return{iso,cx:r.left+r.width/2}});
const shifts=[...document.querySelectorAll("div.cal-event-pst")].map(e=>{const r=e.getBoundingClientRect(),x=r.left+r.width/2,c=cols.reduce((a,b)=>Math.abs(b.cx-x)<Math.abs(a.cx-x)?b:a),t=n(e),h=t.match(/(\\d{1,2}):(\\d{2})\\s+(\\d{1,2}):(\\d{2})/);return h&&{date:c.iso,start:p(h[1])+":"+h[2],end:p(h[3])+":"+h[4],note:t.replace(/\\(.*\\)/,"").trim()}}).filter(Boolean);
try{const r=await fetch(API+"/api/shifts/import",{method:"POST",headers:{Authorization:"Bearer "+TOK,"Content-Type":"application/json"},body:JSON.stringify({from:cols[0].iso,to:cols[cols.length-1].iso,shifts})});const j=await r.json();
alert(r.ok?"Tempo ✓ "+j.count+" shift(s) du "+cols[0].iso.slice(8)+"/"+cols[0].iso.slice(5,7)+" au "+cols[cols.length-1].iso.slice(8)+"/"+cols[cols.length-1].iso.slice(5,7)+(j.added||j.removed?" ("+j.added+" nouveau(x), "+j.removed+" retiré(s))":" (rien de changé)"):"Tempo : erreur "+(j.error||r.status))}catch(e){alert("Tempo : impossible de joindre l'API ("+e.message+")")}})()`;
  return "javascript:" + encodeURIComponent(src.replace(/\n/g, ""));
}

function renderLogin(msg = "") {
  setHeader("Bienvenue", "Tempo");
  view.innerHTML = `<div class="card login">
    <div class="section-title" style="margin-top:0">Connexion</div>
    <form class="form" id="lf">
      <label class="f full">URL de l'API<input name="api" value="${esc(API)}" required></label>
      <label class="f full">Token<input name="token" type="password" autocomplete="current-password" required></label>
      <div class="full row"><button class="btn primary">Entrer</button><span class="hint">${esc(msg)}</span></div>
    </form></div>`;
  $("#lf").onsubmit = (e) => {
    e.preventDefault();
    const f = Object.fromEntries(new FormData(e.target));
    localStorage.setItem("tempo_api", f.api.trim());
    localStorage.setItem("tempo_token", f.token.trim());
    location.reload();
  };
}

function render() {
  if (!state.plan) return;
  document.querySelectorAll(".tabs button").forEach((b) => b.classList.toggle("on", b.dataset.tab === state.tab));
  if (state.tab === "today") renderToday();
  else if (state.tab === "week") renderWeek();
  else if (state.tab === "add") renderAdd();
  else renderSettings();
}

async function refresh(rerender = true) {
  await load(state.tab === "week" && state.weekDate ? state.weekDate : localNow().date);
  if (rerender) render();
}

document.querySelector(".tabs").onclick = async (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  state.tab = b.dataset.tab;
  if (state.tab === "today" && state.weekDate) {
    state.weekDate = null;
    await refresh(false);
  }
  render();
  window.scrollTo({ top: 0, behavior: "smooth" });
};

view.addEventListener("click", async (e) => {
  const w = e.target.closest("[data-week]");
  if (w) {
    const delta = +w.dataset.week;
    state.weekDate = delta === 0 ? localNow().date : addDays(state.plan.days[0].date, delta);
    await refresh();
    return;
  }
  const ds = e.target.closest("[data-daysel]");
  if (ds) {
    state.weekSel = ds.dataset.daysel;
    renderWeek();
    return;
  }
  const el = e.target.closest("[data-id]");
  if (el && !el.classList.contains("minor")) openItem(el.dataset.id);
});
$("#sheetBg").onclick = closeSheet;
let lastWide = innerWidth >= 900;
addEventListener("resize", () => { const w = innerWidth >= 900; if (w !== lastWide && state.tab === "week") { lastWide = w; renderWeek(); } lastWide = w; });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeSheet(); });

async function boot() {
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
  const lm = location.hash.match(/^#login=([^&]+)(?:&api=(.+))?$/);
  if (lm) {
    localStorage.setItem("tempo_token", decodeURIComponent(lm[1]));
    if (lm[2]) localStorage.setItem("tempo_api", decodeURIComponent(lm[2]));
    history.replaceState(null, "", location.pathname);
    location.reload();
    return;
  }
  if (!TOKEN || !API || API.includes("TON-PSEUDO")) return renderLogin();
  if (location.hash === "#reglages") state.tab = "settings";
  view.innerHTML = `<div class="empty"><span class="loader"></span>Chargement…</div>`;
  try {
    await load();
    state.settings = await api("/api/settings").catch(() => null);
    render();
    const m = location.hash.match(/^#item=(.+)$/);
    if (m) openItem(decodeURIComponent(m[1]));
  } catch (err) {
    if (err.message !== "401") view.innerHTML = `<div class="empty">Impossible de joindre l'API.<br><span class="hint">${esc(err.message)}</span></div>`;
  }
  setInterval(() => { if (state.tab === "today" && !$("#sheet").classList.contains("on")) renderToday(); }, 60000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden && TOKEN) refresh().catch(() => {}); });
}

boot();
