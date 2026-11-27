# Bahrawy test checklist

Run on the deployed site, on a phone and a laptop. Tick each line. "Real AI" means the reply is
not the canned offline demo text.

## 0. Setup
- [ ] `/api/ai` shows `{"ok":true,"gemini":true,"openrouter":true}`
- [ ] Badge in the header says the AI is ready
- [ ] No red errors in the browser console on load

## 1. Hint ladder
- [ ] Paste an exercise, start: rung 1 hint appears (real AI, short)
- [ ] "Next hint" gives rung 2 then rung 3; the final answer is never given
- [ ] Type an attempt and "Check my thinking": feedback refers to what you wrote
- [ ] Quick check question appears, answer it, get feedback
- [ ] Ask for the answer directly: Bahrawy kindly refuses and offers a smaller step

## 2. Focus session
- [ ] Add a task, "split into steps" fills the steps box
- [ ] Start with the 20 seconds (demo) reminder: a reminder appears after about 20 s and names the step
- [ ] Ignore it: next reminder is a tiny next move with a content question
- [ ] "I'm stuck" and "I got distracted" give a kind, short reply
- [ ] Pause, break, resume and Done work; voice reads reminders (or stays silent without errors)

## 3. Course upload
- [ ] PDF (text based, a few pages): added, section count shown
- [ ] Word (.docx): added
- [ ] Text file (.txt): added
- [ ] Photo of notes (JPG/PNG): added, transcription looks right (needs a Gemini flash-lite or OpenRouter vision model)
- [ ] Library lists all files; delete one; reload the page: files are still there

## 4. Understand
- [ ] Ask about a concept: 4 short pieces, "Got it" moves on, ends with options to test or make cards

## 5. Flashcards
- [ ] "Make cards from my sections": cards appear with sensible front/back
- [ ] Flip, mark Got it / Again; deck progress updates

## 6. Quiz
- [ ] Start: several questions, mix of multiple choice and short answer
- [ ] Multiple choice shows right/wrong and a reason
- [ ] Short answer is graded with feedback
- [ ] Results screen shows a score and weak topics

## 7. Exam prep
- [ ] Enter exam name and a date a few days away: day-by-day plan appears
- [ ] Plan items open the right mode (cards, quiz, understand)

## 8. Mock exam
- [ ] "Start a mock exam": questions run with the timer, no hints
- [ ] Finish: score and weak topics shown

## 9. Failure and safety
- [ ] Temporarily set a wrong `GEMINI_API_KEY` and `OPENROUTER_API_KEY`, redeploy: toast says "Bahrawy is resting, try again in a minute.", app falls back to offline hints, nothing breaks, no technical text shown
- [ ] Restore the keys, redeploy, confirm AI is back
- [ ] Open DevTools > Network: no API key appears in any request or in the page source
- [ ] Send 41+ requests quickly: later ones get the friendly "try again in a minute" message
- [ ] Switch language (English, French, Arabic): replies and layout still work
