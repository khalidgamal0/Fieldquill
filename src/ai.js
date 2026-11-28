// All Firebase AI Logic usage lives here.
import { initializeApp } from "firebase/app";
import { initializeAppCheck, ReCaptchaV3Provider } from "firebase/app-check";
import { getAI, getGenerativeModel, GoogleAIBackend, InferenceMode, Schema } from "firebase/ai";

const env = import.meta.env;
export const MOCK = env.VITE_MOCK_AI === "1";
// Cloud model name must always be set explicitly (the SDK throws AI/no-model otherwise).
export const CLOUD_MODEL = env.VITE_CLOUD_MODEL || "gemini-3.5-flash-lite";
const TASK_TYPES = ["action", "follow_up", "risk", "idea", "other"];

export let ON_DEVICE_OPTIONS = null;
let smallModel, deviceModel, cloudNoteModel, bigModel;

function init() {
  if (smallModel || MOCK) return;
  const app = initializeApp({
    apiKey: env.VITE_FIREBASE_API_KEY, authDomain: env.VITE_FIREBASE_AUTH_DOMAIN,
    projectId: env.VITE_FIREBASE_PROJECT_ID, appId: env.VITE_FIREBASE_APP_ID,
  });
  // AI Logic requires App Check: debug token on localhost, reCAPTCHA v3 in production.
  // The debug token is used ONLY by the dev server (env.DEV), so it can never end up in a production bundle.
  const debugToken = env.DEV ? env.VITE_APPCHECK_DEBUG_TOKEN : "";
  if (debugToken) {
    self.FIREBASE_APPCHECK_DEBUG_TOKEN = debugToken === "true" ? true : debugToken;
  }
  // Only start App Check when a debug token or a site key is configured (a demo host without App Check enforcement skips it).
  if (debugToken || env.VITE_APPCHECK_SITE_KEY) {
    initializeAppCheck(app, { provider: new ReCaptchaV3Provider(env.VITE_APPCHECK_SITE_KEY || "unset"), isTokenAutoRefreshEnabled: true });
  }
  const ai = getAI(app, { backend: new GoogleAIBackend() });

  const S = Schema;
  const noteSchema = S.object({
    properties: {
      summary: S.string(),
      tasks: S.array({ items: S.object({ properties: { task: S.string(), type: S.enumString({ enum: TASK_TYPES }) } }) }),
    },
  });
  // Chrome's on-device model: English text only (the Prompt API supports en/es/ja/de/fr, not Arabic).
  // The SAME options are used for availability() and create(), as Chrome requires.
  ON_DEVICE_OPTIONS = { expectedInputs: [{ type: "text", languages: ["en"] }], expectedOutputs: [{ type: "text", languages: ["en"] }] };
  // Private, single-note work: on-device first, cloud fallback. One schema for both engines.
  smallModel = getGenerativeModel(ai, {
    mode: InferenceMode.PREFER_ON_DEVICE,
    onDeviceParams: { createOptions: ON_DEVICE_OPTIONS, promptOptions: { responseConstraint: noteSchema } },
    inCloudParams: { model: CLOUD_MODEL, generationConfig: { responseMimeType: "application/json", responseSchema: noteSchema } },
  });
  // Same on-device options but NO automatic cloud fallback and no JSON schema, so a failure shows its real error
  // (PREFER_ON_DEVICE hides it by silently switching to the cloud). The app then falls back to the cloud itself.
  deviceModel = getGenerativeModel(ai, {
    mode: InferenceMode.ONLY_ON_DEVICE,
    onDeviceParams: { createOptions: ON_DEVICE_OPTIONS },
  });
  // Arabic notes: Chrome's on-device model cannot handle Arabic, so these go to the cloud.
  cloudNoteModel = getGenerativeModel(ai, {
    mode: InferenceMode.ONLY_IN_CLOUD,
    inCloudParams: { model: CLOUD_MODEL, generationConfig: { responseMimeType: "application/json", responseSchema: noteSchema } },
  });
  // Questions across ALL notes: cloud first, on-device if offline.
  bigModel = getGenerativeModel(ai, { mode: InferenceMode.PREFER_IN_CLOUD, inCloudParams: { model: CLOUD_MODEL } });
}

export function enableOnDevice(onProgress) {
  if (MOCK) { onProgress?.(1); return Promise.resolve(); }
  init();
  return smallModel.initializeDeviceModel((v) => onProgress?.(v));
}

// The SDK reports "on_device" / "in_cloud" (lowercase); the UI uses ON_DEVICE / IN_CLOUD.
const normSrc = (s) => (s ? String(s).toUpperCase() : undefined);
const parseJson = (t) => JSON.parse((t.match(/\{[\s\S]*\}/) || [t])[0]);
const hasArabic = (t) => /[\u0600-\u06FF]/.test(t);

export async function analyzeNote(text) {
  if (MOCK) return mockAnalyze(text);
  init();
  const arabic = hasArabic(text);
  const outLang = arabic ? "Arabic (Egyptian)" : "English";
  const prompt =
    "You turn a quick field note into a short summary and follow-up tasks. Return JSON: summary (one short sentence) and tasks (an array of 1 to 3 short actions, each with a type: action, follow_up, risk, idea or other). " +
    `Write the summary and every task in ${outLang}, the language of the note. Never translate English to Arabic or Arabic to English. The type must stay one of the English values. ` +
    "Tasks must be different from each other: merge duplicates, do not repeat the summary, and skip anything the note does not say or clearly imply. " +
    "Keep proper names and technical terms exactly as written (for example 'Varroa' stays 'Varroa'; in Arabic write 'فاروا'). In Arabic notes, 'أقراص حضنة' or 'إطارات حضنة' means frames of brood (not honeycomb cells).\n\nNOTE:\n" + text;
  const finish = (r, m, note) => {
    const out = parseJson(r.response.text());
    if (typeof out.summary !== "string") throw new Error("model returned no summary");
    out.tasks = Array.isArray(out.tasks) ? [...new Map(out.tasks.map((k) => [String(k.task).toLowerCase(), k])).values()].slice(0, 3) : [];
    const source = normSrc(r.response.inferenceSource) || m;
    console.log("[Fieldquill] summarize ran on:", source, "(SDK says:", r.response.inferenceSource, ")");
    return { ...out, source, note };
  };
  const cloud = async (note) => finish(await cloudNoteModel.generateContent(prompt), "IN_CLOUD", note);
  if (arabic) return cloud();
  const plain = prompt + "\n\nReply with ONLY the JSON object, no other text.";
  const t0 = performance.now();
  const secs = () => Math.round((performance.now() - t0) / 1000);
  const msg = (e) => (e && (e.message || String(e))) || "unknown error";
  // One on-device prompt at a time (Chrome's model session cannot take overlapping prompts).
  return runSerial(async () => {
    const errs = [];
    // 1) Firebase AI Logic SDK, on-device only. Retried once on a fresh call if the session was destroyed.
    for (let n = 0; n < 2; n++) {
      try { return finish(await deviceModel.generateContent(plain), "ON_DEVICE"); }
      catch (e) { console.error("SDK on-device attempt " + (n + 1) + " failed", e); errs.push(msg(e)); }
    }
    // 2) Chrome's Prompt API directly: a fresh session per call, destroyed only after the answer arrived.
    const LM = self.LanguageModel;
    if (LM) {
      let s;
      try {
        s = await LM.create(ON_DEVICE_OPTIONS);
        const text = await s.prompt(plain);
        return finish({ response: { text: () => text } }, "ON_DEVICE", "SDK on-device failed (" + errs[errs.length - 1] + "); used Chrome's on-device model directly.");
      } catch (e) { console.error("direct on-device failed", e); errs.push("direct: " + msg(e)); }
      finally { try { s && s.destroy(); } catch {} }
    }
    // 3) Cloud, with the real on-device errors shown on the card.
    const why = errs.join(" | ");
    try { return await cloud("On-device failed after " + secs() + "s (" + why + "), used cloud."); }
    catch (e2) { throw new Error(why + " | cloud retry: " + msg(e2)); }
  });
}

let chain = Promise.resolve();
function runSerial(fn) { const p = chain.then(fn, fn); chain = p.catch(() => {}); return p; }

/** Whether Chrome's on-device model is usable with the exact options the app uses. */
export async function onDeviceStatus() {
  const chrome = (navigator.userAgent.match(/Chrome\/(\d+)/) || [])[1] || "?";
  if (MOCK) return { chrome, api: true, availability: "available" };
  init();
  const LM = self.LanguageModel;
  if (!LM) return { chrome, api: false, availability: "no LanguageModel API" };
  try {
    const availability = await LM.availability(ON_DEVICE_OPTIONS);
    if (availability !== "available") return { chrome, api: true, availability };
    const t0 = performance.now();
    try { await deviceModel.generateContent("Reply with the word OK."); return { chrome, api: true, availability: "available, test prompt OK in " + Math.round(performance.now() - t0) + " ms" }; }
    catch (e) { console.error(e); return { chrome, api: true, availability: "available, but test prompt FAILED: " + (e.message || e) }; }
  } catch (e) { return { chrome, api: true, availability: "error: " + e.message }; }
}

export async function askNotes(question, notes, lang = "en") {
  if (MOCK) return { text: lang === "ar" ? "من ملاحظاتك: (تجريبي)\n\nاقتراح عام: (تجريبي)" : "From your notes: (mock)\n\nGeneral suggestion: (mock)", source: "IN_CLOUD" };
  init();
  const L = lang === "ar"
    ? { a: "من ملاحظاتك:", b: "اقتراح عام:", none: "مفيش في ملاحظاتك حاجة عن ده." }
    : { a: "From your notes:", b: "General suggestion:", none: "Your notes do not mention this." };
  const context = notes.length ? notes.map((n) => `[${n.hive} | ${n.date.slice(0, 10)}] ${n.text}`).join("\n") : "(no notes yet)";
  const r = await bigModel.generateContent(
    "You help someone who keeps repeated field notes. Always answer the question, and always use exactly these two labelled sections, in this order.\n" +
      `Section 1, label "${L.a}": only facts found in the NOTES below, naming the subject and date for each. If the notes say nothing relevant, write: ${L.none}\n` +
      `Section 2, label "${L.b}": practical general suggestions that are NOT in the notes. Never present these as facts from the notes.\n` +
      `Reply in ${lang === "ar" ? "Egyptian Arabic" : "English"}, under 180 words.\n\nNOTES:\n${context}\n\nQUESTION: ${question}`);
  console.log("[Fieldquill] ask ran on:", r.response.inferenceSource);
  return { text: r.response.text(), source: normSrc(r.response.inferenceSource) };
}

function mockAnalyze(text) {
  const t = text.toLowerCase(), tasks = [];
  if (/low stores|feed/.test(t)) tasks.push({ task: "Feed the colony", type: "action" });
  if (/queen cell/.test(t)) tasks.push({ task: "Check queen cells, consider a split", type: "follow_up" });
  if (/varroa|mite|chalkbrood|disease/.test(t)) tasks.push({ task: "Treat and recheck", type: "risk" });
  return Promise.resolve({ summary: text.split(/[.\n]/)[0].slice(0, 90), tasks, source: "ON_DEVICE" });
}
