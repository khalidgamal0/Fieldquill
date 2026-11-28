# Fieldquill

AI field notes for anyone who keeps repeated observations, built for #BuildHybridAI 2026 with **Firebase AI Logic** hybrid inference.

Write or speak a quick note (a hive inspection, a student check-in, a site visit). Fieldquill summarizes it and pulls out follow-up tasks **on your device** using Chrome's Gemini Nano, so the note stays private and works offline. Later, instead of searching through everything, you ask a question and the **cloud Gemini model** answers from all your notes. Answers are split into two parts: **"From your notes"** (facts with subject and date) and **"General suggestion"**, so you can tell what is recorded from what is advice. Every result carries a badge: on-device or cloud.

**Who it is for and what was tested:** Fieldquill can be used by anyone, in any field (teacher, engineer, clinician, beekeeper, and more). We tested it only on **beekeeping notes**, and the demo uses beekeeping. **Language limit:** Chrome's on-device model does not support Arabic, so Arabic notes are summarized in the cloud, not on-device.

## How Firebase AI Logic is used
All AI code is in [`src/ai.js`](src/ai.js), using the `firebase/ai` Web SDK:
- `ONLY_ON_DEVICE` for per-note summary and tasks (explicit on-device options shared by `availability()` and `create()`), with the app falling back to the cloud model itself and showing the real on-device error on the card. If the SDK's on-device call fails twice, the app tries Chrome's Prompt API directly (fresh session per call) before the cloud; the card says which path ran. (`PREFER_ON_DEVICE` hid the error by switching silently, which made failures hard to debug.)
- `PREFER_IN_CLOUD` for questions across all notes.
- `initializeDeviceModel()` on a button click, with download progress.
- `result.response.inferenceSource` to show where each answer ran.
- Firebase App Check: debug token on localhost, reCAPTCHA v3 when a site key is set. The debug token is read only by the dev server and is never included in a production build. If no site key is set (for example a public demo host without App Check enforcement) the app skips App Check and relies on the API key referrer restriction.
- The cloud model name is set explicitly (`gemini-3.5-flash-lite`, override with `VITE_CLOUD_MODEL`).

## Features
- Notes saved in the browser (localStorage), auto-summarized on save, voice input (Chrome's speech service may send audio to Google; typing always works). While the mic is on, the Voice button turns red and reads **Recording… Stop** with a pulsing dot, and a hint says to tap Stop when you finish; it returns to normal when it stops, finishes or fails.
- **Add to a note:** each card has an **Add** button that opens a small dialog with a text box and a Voice button. Cancel, Escape or a click outside closes it. What you add is appended to the note, and **Summarize again** then runs on the whole note, additions included. Only that card is busy while it summarizes.
- Works offline for English notes once the on-device model is downloaded (app shell cached by a service worker).
- English and Arabic UI. Chrome's on-device model supports English, Spanish, Japanese, German and French, not Arabic, so Arabic notes are summarized in the cloud. Each note card shows an on-device or cloud badge.
- Ask: one question over all notes, always answered, with notes-vs-suggestion separation. Type the question or tap **Voice** in the Ask box: the question fills in as you speak and is asked when you stop.

## Privacy
Notes are stored only in your browser. "Summarize" sends a note to the cloud only if the on-device model is unavailable or the note is Arabic. "Ask" sends all notes and your question to the cloud model.

## Run it
Requirements: desktop Chrome 139+ (on-device AI is desktop Chrome only; see Chrome's hardware requirements, about 22 GB free disk and a capable GPU), Node 20+, a Firebase project.

Get the code: `git clone https://github.com/khalidgamal0/Fieldquill.git && cd Fieldquill`

1. In the [Firebase console](https://console.firebase.google.com): create a project, open **AI Logic**, click Get started, choose the Gemini Developer API, and add a Web app.
2. In **App Check**, register the web app. Run the app once, copy the debug token printed in the browser console, add it under App Check > Manage debug tokens, and enforce App Check for AI Logic.
3. In Chrome open `chrome://flags/#prompt-api-for-gemini-nano-multimodal-input`, set **Enabled**, restart Chrome.
4. Configure and start:
```bash
cp .env.example .env     # fill in your Firebase web config
npm install
npm run dev              # http://localhost:5173
```
5. Click **Enable on-device AI** once (the model download can take minutes). "Check on-device AI" shows Chrome's status. Save an English note: it is summarized on-device (green badge). Turn off Wi-Fi to confirm. Use **Ask** for the cloud path. To add to a note, click **Add** on its card, type or speak, click **Add to note**, then **Summarize again**.

### The two on-device buttons
- **Enable on-device AI** downloads Chrome's on-device model (Gemini Nano). Click it once and wait for 100%.
- **Check on-device AI** checks that the model works: it shows Chrome's status and runs a tiny test prompt, then prints "test prompt OK" with the time, or the real error.

If the on-device model is unavailable, the app falls back to the cloud automatically and shows the reason. `VITE_MOCK_AI=1` runs a fake model for UI testing only. Do not use it for real runs.

## What was built
Everything in this repo was written during the contest period (Nov 2026). No pre-existing code. Dependencies: Firebase JS SDK, Vite. Built by Khalid Gamal with AI-tool assistance under his direction: the idea, product decisions and testing are his.

## License
Apache-2.0, see [LICENSE](LICENSE).
