import { analyzeNote, askNotes, enableOnDevice, onDeviceStatus, MOCK } from "./ai.js";
import { T } from "./i18n.js";

const $ = (id) => document.getElementById(id);
const load = (k, d) => JSON.parse(localStorage.getItem(k) || JSON.stringify(d));
const save = (k, v) => localStorage.setItem(k, JSON.stringify(v));
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

let lang = localStorage.getItem("fn.lang") || (navigator.language?.startsWith("ar") ? "ar" : "en");
let tab = "notes";
let notes = load("fn.notes", []); // stored only in this browser (localStorage)
let ui = { askAnswer: "", progress: "", busy: false, addOpen: null, addDraft: {}, addHint: null };
const t = () => T[lang];
const badge = (s) => (s ? `<span class="badge ${String(s).toUpperCase()}">${String(s).toUpperCase() === "ON_DEVICE" ? t().ondev : t().cloud}</span>` : "");

function chrome() {
  document.documentElement.lang = lang; document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
  $("lang").textContent = lang === "ar" ? "English" : "العربية";
  $("tag").textContent = t().tag; $("footer").textContent = t().footer;
  $("status").textContent = (MOCK ? "MOCK AI (UI test) · " : "") + (navigator.onLine ? t().online : t().offline);
  $("tabs").innerHTML = Object.entries(t().tabs).map(([k, v]) => `<button data-tab="${k}" class="${k === tab ? "on" : ""}">${v}</button>`).join("");
}

function noteCard(n) {
  const hint = ui.addHint === n.id ? `<div class="muted">${t().addedHint}</div>` : "";
  const addToggle = `<button data-act="add" ${n.busy ? "disabled" : ""}>${t().add}</button>`;
  return `<div class="card note" data-id="${n.id}"><h3>${esc(n.hive)} ${badge(n.ai?.source)}</h3><div class="meta">${esc(n.date.slice(0, 16).replace("T", " "))}</div>
  <pre>${esc(n.text)}</pre>${n.busy ? `<div class="muted">${t().thinking}</div>` : ""}${n.err ? `<div class="summary" style="border-color:#c0392b;color:#c0392b"><b>AI error:</b> ${esc(n.err)}</div>` : ""}${n.ai?.note ? `<div class="muted">${esc(n.ai.note)}</div>` : ""}${n.ai ? `<div class="summary"><b>${t().summary}:</b> ${esc(n.ai.summary)}</div><ul class="tasks">${(n.ai.tasks || []).map((k) => `<li><span class="type">${esc(t().types[k.type] || k.type)}</span>${esc(k.task)}</li>`).join("")}</ul>` : ""}
  ${hint}
  <div class="row">${addToggle}<button data-act="analyze" ${n.busy ? "disabled" : ""}>${n.busy ? t().thinking : t().reanalyze}</button><button data-act="del" class="ghost">${t().del}</button></div></div>`;
}

const views = {
  notes() {
    return `<section class="card"><h2>${t().newNote}</h2>
      <input id="hive" placeholder="${t().subject}" />
      <textarea id="note" rows="4" placeholder="${t().notePh}"></textarea>
      <div class="row"><button id="save" class="primary">${t().save}</button><button id="mic">🎤 ${t().mic}</button><button id="enable">${t().enable}</button><button id="check">${t().check}</button></div>
      <div id="progress" class="muted">${esc(ui.progress)}</div></section>
    <h2>${t().notesH}</h2>${notes.length ? notes.map(noteCard).join("") : `<p class="muted">${t().none}</p>`}`;
  },
  ask() {
    return `<section class="card"><h2>${t().askH}</h2><p class="muted">${t().askHint}</p>
      <div class="row"><input id="q" placeholder="${t().askPh}" /><button id="askMic">🎤 ${t().mic}</button><button id="ask" class="primary">${t().ask}</button></div>
      <div class="answer" id="askAns">${ui.askAnswer}</div></section>`;
  },
};
function render() {
  if (rec && !rec.btn.isConnected) endRec();
  // Keep what the user is typing when a card finishes summarizing.
  const keep = { hive: $("hive")?.value || "", note: $("note")?.value || "", q: $("q")?.value || "" };
  chrome(); $("app").innerHTML = views[tab]();
  if ($("hive")) { $("hive").value = keep.hive; $("note").value = keep.note; }
  if ($("q")) $("q").value = keep.q;
}

document.addEventListener("click", async (e) => {
  const b = e.target.closest("button"); if (!b) return;
  if (b.id === "lang") { lang = lang === "ar" ? "en" : "ar"; localStorage.setItem("fn.lang", lang); return render(); }
  if (b.dataset.tab) { tab = b.dataset.tab; return render(); }
  if (b.id === "save") {
    const text = $("note").value.trim(); if (!text) return;
    const note = { id: crypto.randomUUID(), hive: $("hive").value.trim() || "Note", date: new Date().toISOString(), text };
    notes.unshift(note); save("fn.notes", notes); ui.progress = t().thinking; ui.addHint = null; render();
    note.busy = true; $("hive").value = ""; $("note").value = ""; render();
    try { note.ai = await analyzeNote(note.text); delete note.err; ui.progress = ""; } // auto-summarize on save
    catch (err) { console.error(err); note.err = String(err.message || err); ui.progress = "AI error: " + note.err; }
    delete note.busy; save("fn.notes", notes);
    return render();
  }
  if (b.id === "check") {
    const s = await onDeviceStatus();
    ui.progress = `Chrome ${s.chrome} · on-device status: ${s.availability}` + (s.availability.startsWith("available") && !s.availability.includes("FAILED") ? " ✓" : s.api ? " (click Enable on-device AI, wait for 100%)" : " (see chrome://on-device-internals)");
    return ($("progress").textContent = ui.progress);
  }
  if (b.id === "mic") return rec && rec.btn === b ? endRec(true) : startRec($("note"), b);
  if (b.id === "enable") {
    $("progress").textContent = "…";
    try { await enableOnDevice((v) => { ui.progress = `${Math.round(v * 100)}%`; $("progress").textContent = ui.progress; }); ui.progress = "✓ on-device model ready"; }
    catch (err) { ui.progress = "On-device model unavailable (" + err.message + "). Cloud will be used."; }
    return ($("progress").textContent = ui.progress);
  }
  if (b.id === "addCancel") return closeAddModal(true);
  if (b.id === "addMic") return rec && rec.btn === b ? endRec(true) : startRec(document.getElementById("addText"), b);
  if (b.id === "askMic") return rec && rec.btn === b ? endRec(true) : startRec($("q"), b, runAsk);
  if (b.id === "addSave") {
    const n = notes.find((x) => x.id === ui.addOpen);
    const box = document.getElementById("addText");
    const extra = (box ? box.value : "").trim();
    if (!extra) return box && box.focus();
    n.text = n.text + "\n" + extra;
    ui.addHint = n.id; delete ui.addDraft[n.id];
    closeAddModal(); save("fn.notes", notes);
    return render();
  }
  const card = b.closest(".note");
  if (card && b.dataset.act) {
    const n = notes.find((x) => x.id === card.dataset.id);
    const act = b.dataset.act;
    if (act === "del") { notes = notes.filter((x) => x !== n); save("fn.notes", notes); if (ui.addOpen === n.id) ui.addOpen = null; return render(); }
    // Add more text to an existing note in a small dialog, then summarize the whole note again.
    if (act === "add") { ui.addHint = null; return openAddModal(n); }
    if (n.busy) return; n.busy = true; ui.addHint = null; render();
    try { n.ai = await analyzeNote(n.text); delete n.err; } catch (err) { console.error(err); n.err = String(err.message || err); }
    delete n.busy; save("fn.notes", notes);
    return render();
  }
  if (b.id === "ask") return runAsk();
});

async function runAsk() {
  const box = $("q"); if (!box) return;
  const q = box.value.trim(); if (!q) return;
  const out = $("askAns"); if (out) out.textContent = t().thinking;
  try { const r = await askNotes(q, notes, lang); ui.askAnswer = badge(r.source) + esc(r.text); }
  catch (err) { ui.askAnswer = "AI error: " + esc(err.message); }
  if ($("askAns")) $("askAns").innerHTML = ui.askAnswer;
}

// A small dialog for adding to one note. It sits outside #app so a re-render never closes it.
function openAddModal(n) {
  closeAddModal();
  ui.addOpen = n.id;
  const d = document.createElement("div");
  d.id = "addModal"; d.className = "modal";
  d.innerHTML = `<div class="modal-card" role="dialog" aria-modal="true" aria-label="${t().addTitle}">
    <h3>${t().addTitle}</h3>
    <textarea id="addText" data-add="${n.id}" rows="3" placeholder="${t().addPh}">${esc(ui.addDraft[n.id] || "")}</textarea>
    <div class="row"><button id="addSave" class="primary">${t().addSave}</button><button id="addMic">🎤 ${t().mic}</button><button id="addCancel" class="ghost">${t().cancel}</button></div></div>`;
  document.body.appendChild(d);
  const box = d.querySelector("#addText");
  box.focus(); box.setSelectionRange(box.value.length, box.value.length);
}

function closeAddModal(dropDraft) {
  endRec();
  const id = ui.addOpen;
  document.getElementById("addModal")?.remove();
  ui.addOpen = null;
  if (dropDraft && id) delete ui.addDraft[id];
}

// Outside click and Escape close the dialog without adding anything.
document.addEventListener("click", (e) => { if (e.target && e.target.id === "addModal") closeAddModal(true); });
addEventListener("keydown", (e) => { if (e.key === "Escape" && document.getElementById("addModal")) closeAddModal(true); });

// Voice input with a clear recording state: the button turns red and says Stop while listening.
let rec = null;

function startRec(field, btn, after) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return alert(t().noVoice);
  endRec();
  const sr = new SR();
  sr.lang = lang === "ar" ? "ar-EG" : "en-US";
  sr.continuous = true; sr.interimResults = true;
  let base = field.value;
  const hint = document.createElement("div");
  hint.className = "muted rec-hint"; hint.textContent = t().recHint;
  btn.closest(".row")?.insertAdjacentElement("afterend", hint);
  const html = btn.innerHTML;
  btn.classList.add("rec");
  btn.innerHTML = `<span class="dot"></span>${t().recStop}`;
  rec = { sr, field, btn, html, hint, after };
  sr.onresult = (ev) => {
    let interim = "";
    for (let i = ev.resultIndex; i < ev.results.length; i++) {
      const r = ev.results[i];
      if (r.isFinal) base = (base ? base + " " : "") + r[0].transcript.trim();
      else interim += r[0].transcript;
    }
    field.value = base + (interim ? (base ? " " : "") + interim : "");
    if (field.dataset.add) ui.addDraft[field.dataset.add] = field.value;
  };
  sr.onerror = (e) => { console.error("speech error", (e && e.error) || e); endRec(); };
  sr.onend = () => endRec(true);
  try { sr.start(); } catch (e) { console.error(e); endRec(); }
}

function endRec(runAfter) {
  if (!rec) return;
  const { sr, btn, html, hint, after } = rec;
  rec = null;
  try { sr.onresult = sr.onend = sr.onerror = null; sr.stop(); } catch {}
  btn.classList.remove("rec");
  btn.innerHTML = html;
  hint?.remove();
  if (runAfter && after) after();
}

// Keep an in-progress "Add" draft when the page re-renders (language switch, another card finishing).
document.addEventListener("input", (e) => { const el = e.target; if (el?.dataset?.add) ui.addDraft[el.dataset.add] = el.value; });

addEventListener("online", chrome); addEventListener("offline", chrome);
if ("serviceWorker" in navigator && import.meta.env.PROD) navigator.serviceWorker.register("/sw.js");
render();
