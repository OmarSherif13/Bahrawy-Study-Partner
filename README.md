# Bahrawy on Vercel (free plan)

Bahrawy is a single web page (`index.html`) plus one server function (`api/ai.js`).
The page never sees an API key. The function holds the keys, calls free AI models, and
automatically moves to the next model when one is out of quota, slow, or broken.

```
index.html     the app (original design and features, plus a small shim at the top)
api/ai.js      the server function (Gemini first, OpenRouter as backup)
vercel.json    function timeout (60 s) and basic security headers
README.md      this file
TEST_CHECKLIST.md
```

No database. No login. No build step.

---

## Part 1: Get two free API keys (5 minutes)

**A. Gemini key (main model)**
1. Go to https://aistudio.google.com/apikey and sign in with a Google account.
2. Click **Create API key**. Copy it somewhere safe (a note on your phone is fine for now).

**B. OpenRouter key (backup models)**
1. Go to https://openrouter.ai and create an account.
2. Open https://openrouter.ai/settings/keys and click **Create Key**. Copy it.
3. Open https://openrouter.ai/settings/privacy and read the data settings. If you want to avoid
   free hosts that may train on prompts, turn off the options that allow it (this can reduce
   which free models are available; the app still works with Gemini alone).

Never paste these keys into `index.html`, into GitHub, or into a chat.

---

## Part 2: Put the files on GitHub

1. Go to https://github.com and sign in (create a free account if needed).
2. Click **+** (top right) then **New repository**. Name it `bahrawy`. Keep it **Public** or **Private** (both work). Click **Create repository**.
3. On the new repository page click **uploading an existing file**.
4. Drag in `index.html`, `vercel.json`, `README.md`, `TEST_CHECKLIST.md`, **and the `api` folder** (the folder must contain `ai.js`).
   - If dragging the folder does not work in your browser, click **Add file > Create new file**, type `api/ai.js` as the name (typing the slash creates the folder), paste the contents of `ai.js`, and click **Commit**.
5. Click **Commit changes**.
6. Check that the repository shows `api/ai.js`, `index.html` and `vercel.json` at the top level.

---

## Part 3: Deploy on Vercel

1. Go to https://vercel.com/signup and choose **Continue with GitHub**. Choose the **Hobby** (free) plan.
2. Click **Add New... > Project**. Find `bahrawy` and click **Import**. (If it is missing, click **Adjust GitHub App Permissions** and allow the repository.)
3. On the configure screen:
   - **Framework Preset:** `Other`
   - Leave Build Command, Output Directory and Install Command empty.
   - Open **Environment Variables** and add two:
     - Name `GEMINI_API_KEY`, value = your Gemini key, click **Add**
     - Name `OPENROUTER_API_KEY`, value = your OpenRouter key, click **Add**
4. Click **Deploy**. Wait about a minute. You get a link like `https://bahrawy-xxxx.vercel.app`.

### If you add or change a key later, you must redeploy
Environment variables are only read by new deployments.
1. Project > **Settings > Environment Variables**, add or edit the value.
2. Project > **Deployments**, click the three dots on the latest deployment, **Redeploy**.

---

## Part 4: Test it

1. Open `https://YOUR-SITE.vercel.app/api/ai` in the browser. You should see
   `{"ok":true,"gemini":true,"openrouter":true}`.
   If one says `false`, that key is missing: fix it and redeploy.
2. Open the site. In the header the badge should say the AI is ready.
3. Start a hint ladder and see if the hint reads like a real answer, not the canned demo text.
4. Go through `TEST_CHECKLIST.md`.

### If something is wrong
| Symptom | Fix |
|---|---|
| `/api/ai` shows 404 | `api/ai.js` is not in the repo, or sits inside another folder. It must be exactly `api/ai.js` at the top. |
| `/api/ai` shows `gemini:false` | Key not set, or you did not redeploy after adding it. |
| Toast says "Bahrawy is resting, try again in a minute." | Both providers refused (daily free quota used up, wrong key, or a model was retired). Open Vercel > project > **Logs**: lines show provider, model and status only (never student text). |
| Works on the Vercel link but not on your own domain | Add the domain in the optional variable `ALLOWED_ORIGINS` (below) and redeploy. |
| Voice sounds robotic or is missing | The app uses your browser's built-in `speechSynthesis`. Quality depends on the device. |

### Optional environment variables
| Name | Meaning |
|---|---|
| `ALLOWED_ORIGINS` | Extra allowed sites, comma separated, e.g. `https://bahrawy.example.com` |
| `RATE_LIMIT_MAX` | Requests per IP per window (default 40) |
| `RATE_LIMIT_WINDOW_MS` | Window length in ms (default 600000 = 10 min) |
| `OPENROUTER_DENY_DATA_COLLECTION` | `1` asks OpenRouter to use only hosts that do not store or train on prompts (fewer free models) |
| `GEMINI_MODELS_QUICK`, `GEMINI_MODELS_DEFAULT`, `GEMINI_MODELS_COMPLEX`, `GEMINI_IMAGE_MODELS`, `OPENROUTER_MODELS`, `OPENROUTER_IMAGE_MODELS` | Comma separated model lists. Use these when Google or OpenRouter rename or retire a model, **without editing code**. |

---

## What the server function does

1. Accepts only `POST` from the site's own origin (other origins get 403), rejects bodies over about 3.5 MB, more than 20 messages, 60,000 characters, 3 images, and image types other than JPEG/PNG/WebP.
2. Per-IP limit (default 40 requests per 10 minutes). Best effort: it lives in memory of each warm serverless instance, so it slows abuse but is not a hard guarantee.
3. Tries Gemini models in order, then OpenRouter free models. Moves on after 429, quota errors, timeouts, 5xx, empty answers, or errors hidden inside a 200 reply. A failing model is skipped for a while.
4. For quizzes, flashcards, lessons, focus notes and grading, checks the JSON. If invalid it retries the same model once with a correction, then moves on.
5. Photos are sent only to image-capable models.
6. If everything fails it returns HTTP 503 with `Bahrawy is resting, try again in a minute.` The page shows that as a toast and the app's built-in offline hints take over. No raw provider errors reach the page.

---

## Models and limits used (checked 27 Nov 2026)

These change often. Re-check before the event.

**Gemini (free tier, via the Gemini API)**
- Models: `gemini-3.8-flash`, `gemini-3.6-flash`, `gemini-3.5-flash-lite`, `gemini-3.1-flash-lite`. Google's pricing page lists all four as free of charge. Image input is listed for the two flash-lite models, so those handle photos.
- Limits: Google's own rate-limit page no longer prints numbers (it says to check AI Studio). A third-party tracker published 13 Nov 2026 reports about 5 requests/min and 20 requests/day for 3.8-flash and 3.6-flash, and 10 requests/min and 500 requests/day for the two flash-lite models. A Google forum post confirms 20/day for 3.8 Flash. Treat these as approximate and check your own limits in AI Studio. Daily quota resets at midnight Pacific.
- Order: quick prompts use flash-lite only; normal prompts start with 3.8-flash then flash-lite; complex prompts add 3.6-flash.

**OpenRouter (free models, backup)**
- Text: `nvidia/nemotron-3.5-super-vl:free`, `nvidia/nemotron-3-ultra-550b-a55b:free`, then `openrouter/free` (router).
- Photos: `nvidia/nemotron-3.5-super-vl:free`, `inclusionai/ling-3.2-flash:free`, then `openrouter/free`.
- Limits: 20 requests/min and 50 requests/day across all `:free` models together (1,000/day after a lifetime top-up of at least 10 USD). Failed attempts count.

**Capacity, plainly:** with only free keys, the whole site gets very roughly 500 + 20 + 20 Gemini requests plus 50 OpenRouter requests per day, shared by every user. That is fine for a demo and a few testers. It is not enough for a classroom of students all day. Focus sessions call the AI at every reminder, so long sessions burn requests. When quota ends the app still works with its offline hints. Before the event, test early and consider keeping the first demo short, or adding a small paid balance on OpenRouter.

---

## Privacy and ethics

**Sentence for the team's ethics section:**
> Student content (messages, uploaded course files and photos) passes through our server to third-party AI providers (Google Gemini and OpenRouter and the free model hosts behind it), and we store none of it ourselves.

Things you should know and say honestly:
- Google's free Gemini tier may use submitted content to improve its products, and humans may review it. Google's terms also require the paid service when an app is offered to users in the EEA, Switzerland or the UK, and free-tier apps must not be aimed at under-18s. Bahrawy targets university students (adults), but for real use in those regions, switch to a paid key.
- Some OpenRouter free model hosts may log or train on prompts unless you disable that in your OpenRouter privacy settings or set `OPENROUTER_DENY_DATA_COLLECTION=1`.
- The app stores the student's profile and course library only in the student's own browser (`localStorage`). Our server keeps nothing and its logs hold only provider, model and status codes.
- Tell students not to upload anything confidential.
- Vercel's Hobby plan is for personal, non-commercial use. A competition demo is fine; a real product needs a paid plan.

---

## What was and was not tested

**Tested here (27 Nov 2026):**
- `api/ai.js`: 18 automated checks with simulated providers: Gemini-first order, fallback on 429/quota/timeout/5xx, invalid-JSON retry then next model, images only to image models, friendly failure with no raw errors, per-IP limit, origin/CORS check, size limits, key never appears in any response.
- The real `index.html` in headless Chrome against the real function (providers simulated): AI-ready badge, hint ladder with check-my-thinking and quick question, focus session with AI reminders and stuck button, uploads of a PDF, a Word file, a text file and a photo (the photo reached the function as an image), understand mode, flashcards, quiz (including short answer grading), exam plan, mock exam, and the all-models-down path (friendly toast, offline hints, no crash). 25 of 25 checks passed.

**Not tested (I could not):**
- Real calls to Gemini or OpenRouter. I had no keys and the sandbox cannot reach them. So I have not seen real model output quality, real JSON reliability, or real free quotas, and model names or limits may differ from what I found online.
- A real Vercel deployment (Hobby timeouts, cold starts, headers).
- Real phones, Safari, Arabic and French content with real models, and the voice on different devices.
- Large PDFs near the 4.5 MB request limit. The page shrinks photos before upload, but very large files may fail.

So the first thing to do after deploying is Part 4 and the checklist, with real keys.

---

## Lecture upgrade (27 Nov 2026): what changed

**New in the app:** "Explain this whole lecture" (in parts, with Simplify on each part), a saved mock-exam review (retry missed, flashcards from mistakes), a source-grounded lecture pipeline (page-by-page extraction with AI vision for scans and figures, sections by the lecture's own headings with page references, a stored structured record per section, a coverage check with "Fill the gaps"), step-by-step problem walkthroughs with "Try a similar one", an "Ask about this lecture" box, and a course library (up to 60 files per course, unlimited courses, rename / delete / reorder, resume after interruption).

**Storage:** courses are kept in the browser's IndexedDB on the device (the limit is set by the browser, usually hundreds of MB; the Course tab shows used / available). Clearing the site's data erases them. A full storage shows a friendly message. Lectures saved by the earlier version are moved automatically and offered for processing.

### New optional environment variables (all optional; the app works with the free keys only)
| Name | What it does |
|---|---|
| `ANTHROPIC_API_KEY` | Turns on Claude. Sonnet 5.5 is used first for the hard jobs (lecture structuring, mock exam, gap analysis); Haiku 5.5 is a cheap fallback for everything else. Without it, the free Gemini / OpenRouter models do all jobs. |
| `CLAUDE_DISABLED=1` | Kill switch: never call Claude, even if the key is set. |
| `COMPLEX_PROVIDER=gemini` | Keep the hard jobs on Gemini first; Claude only as fallback. |
| `CLAUDE_FAST_MODEL`, `CLAUDE_STRONG_MODEL` | Override model ids (defaults `claude-haiku-5-5`, `claude-sonnet-5-5`). |
| `RATE_LIMIT_MAX` | Requests per IP per window. Default raised from 40 to 150 because processing a lecture makes many requests. |

### Budget notes (prices checked 27 Nov 2026, see the final report)
Haiku 5.5: $0.10 in / $0.50 out per million tokens up to 100,000 prompt tokens ($0.50 / $2.50 above). Sonnet 5.5: $2 in / $10 out. The app never sends more than about 55,000 characters in one request, processes each lecture once and reuses the stored records. Open the hidden request counter by tapping the Bahrawy logo 5 times (or add `?debug=1` to the address). It counts on that device only; set a spend limit in the Anthropic console as the real safety net.

---

## Round 2 update (Stuck chat, memory, verification, course link, policies)

- **Stuck is now a chat.** Real reply box above the bottom tabs (Enter sends, Shift+Enter = new line). The form collapses to a "New question" button after "Help me start".
- **One "More help" button** (nudge → method → exact next step). Typing "hint" or "I'm stuck" does the same. No ladder, no per-message duplicate buttons.
- **Memory.** The question, every student message, last step and hints given are sent with each request (kept in this browser; resumes after a tab switch). Hints are never repeated.
- **Verification in code.** `mathCheck()` (no `eval`) checks equations by substitution and passes a CODE CHECK to the tutor. Correct answer = one plain line + a completion card + one star. Stars only when solved or a focus session is completed.
- **Course link.** Stuck and Focus calls carry course name, sections, a compact digest and the top 3 matching passages. A "Using: …" chip shows what is sent and lets the student switch it off. Files stay on the device.
- **Policies.** Privacy, Terms and How Bahrawy works (footer on every tab and in the Bahrawy tab), consent checkbox at first upload, AI disclaimer under Stuck/Focus input.
- **Tutor system prompt** lives in `tutorSys()` in `index.html`.

**Before publishing:** set `CONTACT_EMAIL` in `index.html` (it is empty), and review the policy wording with your team.
**Known limits:** retrieval is keyword scoring (no embeddings); policy pages are English only; code verification covers one-variable equations; all testing used a mock AI, so run `TEST_CHECKLIST_ROUND2.md` on the real site.

## Round 3 update: reply guards (Stuck and Focus)

Every tutor reply is checked in code before it is shown:
- **No repeats.** Word overlap above 70% with any earlier tutor reply (or a repeated hint) hides the reply. The AI is called once more with "Your last reply repeated an earlier one. Give only a new idea that moves the student forward." If it still repeats, the student sees "Try the next step yourself and tap Check my thinking." (not stored as a hint). More help ignores a second tap while a reply is loading.
- **Language lock.** Every call says "Reply only in Arabic/English (French if the profile is French), matching the student's last message. Never switch language." A message with only numbers uses the earlier messages, then the question. A mixed message uses the question's language. A reply in the wrong script is retried once, then replaced by the fallback in the right language.
- **Length cap.** `maxTokens: 150` is sent to the server (`api/ai.js` accepts 40–2048; Gemini gets +512 because thinking models count reasoning against the limit). Prompt line: "One idea per reply, maximum 3 sentences." Replies over 3 sentences are trimmed to 3.
- The tutor system prompt has the new "Before replying, check…" line.
Focus (Stuck / tiny-move / reminder notes) uses the same guards; when a Focus note repeats, the existing offline line is shown instead.

## Round 4 update: StudyBuddy-style restyle (visual only)
- All colours, radii and fonts are CSS variables at `:root` and `[data-theme="dark"]` in `index.html`. Light is the default; dark follows the phone setting until the Dark/Light button is used (the choice is then remembered).
- Fonts: Plus Jakarta Sans (Latin) and Cairo (Arabic), one Google Fonts link with a system fallback. Arabic switches the page to RTL.
- New home: greeting row, "Stuck on homework?" hero (opens Stuck), 2×2 Study tools, "Continue studying" cards (only when a course exists). The star pill appears only once there is at least one star.
- Floating tab bar with Stuck as the raised centre button. Chat has a top bar (back, "AI Tutor", "New question"), navy student bubbles, outlined tutor bubbles, pill input with a round send button.
- No behaviour, AI call, test id or text changed (except the new labels on the home screen).

## Body doubling + cleanup/responsive pass
- Focus > "Work alongside me": AI works its own steps one at a time (max one ahead, never the final result; leak check + safe fallback). See TEST_CHECKLIST_BODY_DOUBLING.md.
- Text cut/moved: legal and storage text now lives on one Privacy & data page; tips behind "?"; advanced options under "More options". Changed strings are in EN/FR/AR. Terms and How-it-works pages are English only.
- Layout: phones get bottom nav; 768px+ side nav and a 760px reading column; 1024px+ two-column Course. Uses rem/clamp, dvh, safe areas, keyboard handling, reduced motion.
