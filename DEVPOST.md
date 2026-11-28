# Devpost text (English)

**Name:** Fieldquill
**Tagline:** AI field notes: summarized privately on your device, answered from everything you wrote.
**Platform:** Web (Chrome)

## Inspiration
I come from a family of beekeepers. Inspection notes are written fast, often with weak internet, and later nobody can find "which hives needed feeding?". The same problem exists for anyone who keeps repeated observations: a teacher tracking students, an engineer visiting sites, a clinician following patients.

## What it does
You write or speak a short note. Fieldquill summarizes it and extracts follow-up tasks on-device with Chrome's Gemini Nano, so it is private and works offline. Later you ask a question ("Which hives need feeding this week?"), typed or by voice, and the cloud Gemini model answers from all your notes. Each answer is split into "From your notes" (facts with subject and date) and "General suggestion", so recorded facts and advice are never mixed. Badges show whether each result ran on-device or in the cloud. If you remember something later, each note card has an **Add** button that opens a small dialog (typed or spoken): the text is appended to that note, and **Summarize again** re-runs on the whole note, additions included.

## How we used Firebase AI Logic
- Hybrid inference in the Web SDK: on-device first (`ONLY_ON_DEVICE`, then an explicit cloud fallback that shows why) for per-note work, `PREFER_IN_CLOUD` for multi-note questions.
- Structured output: `responseSchema` on the cloud model, and a strict "reply with ONLY JSON" prompt on-device, both parsed into the same summary + tasks shape.
- `initializeDeviceModel()` with download progress, `inferenceSource` for the badges.
- App Check (debug token locally, reCAPTCHA v3 in production).

## Honest limits
Fieldquill can be used by anyone in any field, but we tested it only on beekeeping notes. Chrome's on-device model supports English, Spanish, Japanese, German and French, not Arabic, so Arabic notes (the app has an Arabic UI) are summarized in the cloud, not on-device. Notes are stored only in the browser; "Ask" sends all notes to the cloud model.

## Testing instructions
Use desktop Chrome with the on-device model available. Click "Enable on-device AI" first: it downloads the on-device model (once, can take minutes). Then click "Check on-device AI": it checks that the model works and shows "test prompt OK". Save an English note: the badge shows on-device. To add to an existing note, click **Add** on its card, type or speak, click **Add to note**, then **Summarize again**: the new summary covers the whole note. Voice is clear about state: the button turns red and reads "Recording… Stop" while the mic is on, and tapping it again stops. Arabic notes use the cloud. Without a capable device the app still works through the cloud.

## Impact
For small teams and solo workers with weak internet and private records: routine note work stays on the device, and the cloud is used only for big questions.

## What's next
Photo notes (multimodal), more languages on-device as Chrome adds them, Android.

## Code
Public repository (Apache-2.0): https://github.com/khalidgamal0/Fieldquill

## Built during the contest
The whole project was created during the submission period. Pre-existing code: none. Tools: Vite, Firebase JS SDK. Built by Khalid Gamal with AI-tool assistance under his direction: the idea, product decisions and testing are his.
