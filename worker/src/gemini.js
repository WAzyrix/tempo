import { hhmm, weekday, addDays } from "./tz.js";

const JOURS = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"];

export async function askGemini(env, prompt) {
  if (!env.GEMINI_API_KEY) throw new Error("GEMINI_API_KEY manquante");
  const model = env.GEMINI_MODEL || "gemini-3.5-flash";
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: { responseMimeType: "application/json", temperature: 0.6 },
    }),
  });
  if (!res.ok) throw new Error(`Gemini ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const data = await res.json();
  const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") || "{}";
  return JSON.parse(text.replace(/^```json\s*|```$/g, ""));
}

const PROFILE =
  "Profil : Yoann, 18 ans, 1m80 pour 80 kg (avant 75 kg, il veut reperdre le gras pris depuis l'arrêt du handball). " +
  "Étudiant en BTS CIEL option Informatique et Réseaux, à l'aise en Python (POO, sockets TCP), SQL et Linux. " +
  "Objectif cyber : eJPT puis CPTS/OSCP. Matos sport à la maison : barre de traction, poids de 10 kg, élastique, barres de pompes. " +
  "Parle-lui en français, ton direct et détendu, tutoiement, pas de blabla.";

export async function coachMuscu(env, item, feedback, pullMax) {
  const hist = feedback.length
    ? feedback.map((f) => `- ${f.rating}${f.note ? ` (${f.note})` : ""}`).join("\n")
    : "aucun retour pour l'instant";
  const prompt = `${PROFILE}
Il peut faire ${pullMax} tractions strictes d'affilée.
Séance prévue par l'appli (base à adapter, garde la même structure et une durée de 35-40 min) :
${JSON.stringify(item.detail)}
Ses derniers retours sur les séances (du plus récent au plus ancien) :
${hist}
Ajuste séries/répétitions selon les retours (trop dur → baisse, trop facile → monte), et donne pour chaque exo une consigne technique courte.
Réponds en JSON : {"title": string, "intro": string (1 phrase), "warmup": string, "items": [{"name": string, "sets": number, "reps": string, "rest": number, "cue": string}], "cooldown": string, "tip": string}`;
  return askGemini(env, prompt);
}

export async function coachCyber(env, item, feedback) {
  const hist = feedback.length ? feedback.map((f) => `- ${f.rating}${f.note ? ` (${f.note})` : ""}`).join("\n") : "aucun";
  const minutes = item.end - item.start;
  const prompt = `${PROFILE}
Session d'apprentissage cyber de ${minutes} min aujourd'hui.
Leçon du parcours : ${JSON.stringify(item.detail)}
Retours sur les dernières sessions :
${hist}
Prépare-lui la session : ce qu'il doit comprendre, un déroulé minuté qui tient dans ${minutes} min avec la ressource indiquée, les commandes/outils clés, et 3 questions pour vérifier qu'il a compris (avec réponses).
N'invente pas de nom de room ou de lab : utilise la ressource indiquée.
Réponds en JSON : {"why": string, "concepts": [string], "plan": [{"min": number, "step": string}], "commands": [{"cmd": string, "what": string}], "quiz": [{"q": string, "a": string}], "next": string}`;
  return askGemini(env, prompt);
}

export async function parseQuickAdd(env, text, now) {
  const days = Array.from({ length: 8 }, (_, i) => {
    const d = addDays(now.date, i);
    return `${JOURS[weekday(d)]} ${d}${i === 0 ? " (aujourd'hui)" : i === 1 ? " (demain)" : ""}`;
  }).join(", ");
  const prompt = `Tu transformes une phrase en événement d'agenda. On est le ${now.date}, il est ${hhmm(now.min)}, fuseau Europe/Paris.
Jours à venir : ${days}.
Phrase : "${text}"
Types possibles pour "type" : "event" (activité perso), "shift" (service Carrefour / taf), "trip" (voyage ou séjour sur plusieurs jours, ex. chez les grands-parents).
Catégories pour "category" : perso, sortie, sport, jeux, rdv, ecole.
Si l'heure de fin manque, mets une durée logique. Si la phrase est floue, mets "question" avec la précision à demander.
Réponds en JSON : {"type": "event"|"shift"|"trip", "title": string, "category": string, "date": "YYYY-MM-DD", "start": "HH:MM", "end": "HH:MM", "end_date": "YYYY-MM-DD" (trip seulement), "equipment": boolean (trip : a-t-il son matos de sport), "question": string|null}`;
  return askGemini(env, prompt);
}
