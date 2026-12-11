// What is left to prepare for an interview, for the morning e-mail (index.ts), from the learner's prep plan as synced by
// js/learnsync.js (learning_sync.data["hk.prep"][card id], and "hk.coach" for the answers). Plain JS, no Deno API: the
// smoke tests import it in Node. The rules follow js/prepsteps.js prepSteps / dayChecklist: change both together.
// What the server cannot see is left out: the offer's text when it comes from the tracked offer (kept in the browser),
// and the mock interviews (never synced).

const parse = (v) => { if (v && typeof v === "object") return v; try { return JSON.parse(v || "null"); } catch { return null; } };
const words = (s) => String(s || "").trim().split(/\s+/).filter(Boolean).length;
const answered = (r) => !!r && !r.deleted && !!(String(r.text || "").trim() || ["situation", "task", "action", "result"].some((k) => String(r.star?.[k] || "").trim()));
const DAY = { video: ["link", "devices", "room"], onsite: ["route", "bag", "contact"], phone: ["signal", "number"] };

const TEXT = {
  en: {
    research: "Research the company: three quick searches (website, news, the people you will meet)",
    pitch: "Write your answer to \"Tell me about yourself\" for this job",
    stories: "Pick a past example for each key requirement of the offer",
    questions: "Prepare your answers to three likely questions",
    ask: "Choose two or three questions to ask them",
    day: "Day-before checks",
    ready: "Everything is prepared: read your cheat sheet once more.",
    items: { link: "test the video link", devices: "camera, microphone and sound", room: "a quiet, well-lit room",
      route: "route and travel time", bag: "ID and a printed CV", contact: "address and who to ask for", signal: "phone charged, good signal",
      number: "their number and time zone", outfit: "outfit", sheet: "read your cheat sheet" },
  },
  fr: {
    research: "Se renseigner sur l’entreprise : trois recherches rapides (site, actualités, les personnes rencontrées)",
    pitch: "Écrire votre réponse à « Parlez-moi de vous » pour ce poste",
    stories: "Choisir un exemple vécu pour chaque exigence clé de l’offre",
    questions: "Préparer vos réponses à trois questions probables",
    ask: "Choisir deux ou trois questions à leur poser",
    day: "Vérifications de la veille",
    ready: "Tout est prêt : relisez votre fiche une dernière fois.",
    items: { link: "tester le lien de la visio", devices: "caméra, micro et son", room: "une pièce calme et bien éclairée",
      route: "trajet et temps de transport", bag: "pièce d’identité et CV imprimé", contact: "adresse et personne à demander",
      signal: "téléphone chargé, bon réseau", number: "leur numéro et le fuseau horaire", outfit: "tenue", sheet: "relire votre fiche" },
  },
};

// Lines of what is left for one application. data = learning_sync.data (values stored as strings or objects).
export function prepLeft(data, cardId, lang = "en") {
  const T = TEXT[lang === "fr" ? "fr" : "en"];
  const rec = parse(data?.["hk.prep"])?.[cardId] || {};
  const coach = parse(data?.["hk.coach"]) || {};
  const out = [];
  if ((rec.research || []).length < 3) out.push(T.research);
  if (words(rec.pitch) < 40) out.push(T.pitch);
  const reqs = rec.reqs || [];
  const story = (k) => { const id = rec.stories?.[k]; return (id && answered(coach[id])) || String(rec.storyNotes?.[k] || "").trim().length >= 15; };
  if (reqs.filter(story).length < Math.min(3, reqs.length || 3)) out.push(T.stories);
  const qids = rec.qids || [];
  if (!rec.answered && qids.filter((id) => answered(coach[id])).length < Math.min(3, qids.length || 3)) out.push(T.questions);
  if (!rec.asked && (rec.picked || []).length < 2) out.push(T.ask);
  const day = [...(DAY[rec.format] || DAY.video), "outfit", "sheet"].filter((id) => !(rec.day || []).includes(id));
  if (day.length) out.push(`${T.day}${lang === "fr" ? " :" : ":"} ${day.map((id) => T.items[id]).join(", ")}`);
  return out.length ? out : [T.ready];
}
