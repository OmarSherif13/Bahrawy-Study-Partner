# Body doubling + cleanup/responsive: test checklist

Automated (mock AI): e2e_bd 47/47, round2 68/68, guards 27/27, site 24/24, new 49/49, engine 70/70, api 18 + 13.
Layout sweep: 5 widths x light/dark x EN/FR/AR x 6 screens = 180 screens, no horizontal overflow.
NOT tested: the real AI, a real phone keyboard/notch, a real Vercel deployment.

## Body doubling (Focus > "Work alongside me")
- [ ] Toggle is off by default; stays on after reload.
- [ ] Start: AI confirms exercise + length, "Let's work on this together...", shows step 1.
- [ ] Reminders name the current step, ask for nothing, no AI call.
- [ ] "Step done" advances; AI is never more than one step ahead.
- [ ] "Stuck" and "Distracted" buttons and free text change the next step; no comment on attention.
- [ ] Hint ladder works and does not end the session.
- [ ] "Give me the answer" is refused, then the next hint is offered.
- [ ] Show/hide and Speak switches are separate and instant.
- [ ] Pause, End, Turn off always visible and instant.
- [ ] End: 1-2 sentence summary, one check question, break or next task; star awarded.
- [ ] AI down: calm note + plain timer with reminders, no error.
- [ ] Worked problem (e.g. 2x+5=17): no step ever states x=6 / the final value.
- [ ] Repeat in Arabic (RTL), English, French.

## Cleanup
- [ ] One Privacy & data page (Me tab + header "i"); delete-everything needs two taps.
- [ ] One-line "Got it" note before first upload, with Learn more; gone after Got it.
- [ ] "?" tips open short text; advanced options sit under "More options".
