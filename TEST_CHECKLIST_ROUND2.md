# Round 2 test checklist (do on the live site, on a phone)

## Stuck chat
- [ ] Type "Solve for x: 2x + 5 = 17" → Help me start. Form collapses to "New question"; chat box is focused.
- [ ] Reply 3 times without scrolling up. Enter sends, Shift+Enter = new line.
- [ ] First reply already has a useful hint for THIS question.
- [ ] Tap More help 3 times → 3 different, deeper hints. No "Break it down" buttons, no "Hints used up".
- [ ] Type "hint" / "I'm stuck" → same as More help.
- [ ] Turn off Wi-Fi, send → "couldn't send, try again", your text is kept.
- [ ] Switch tab and come back → session is still there.

## Memory
- [ ] After "2x = 12" the next hint is about 12 ÷ 2 or checking 6, not another equation.
- [ ] Hints never repeat; examples are labelled "example, not your problem".

## Verification and stars
- [ ] "x = 6" → one plain "That's it" line, completion card, one star.
- [ ] "x = 7" → short correction at the exact line, no star.
- [ ] 5 More help taps → no star.
- [ ] "One more like this" and "Done" work.

## Course link
- [ ] Upload a lecture → chip "Using: …" appears above the chat and in Focus. Tap to switch/turn off.
- [ ] Ask something in the lecture → says "from your lecture". Ask something not in it → says "this isn't in your uploaded lecture" and answers generally.
- [ ] Focus "Split it for me" uses real sections/exercises.

## Policies and consent
- [ ] Footer links on every tab and in the Bahrawy tab open Privacy / Terms / How it works.
- [ ] First upload asks for consent; Stuck/Focus still work without it.
- [ ] Disclaimer under Stuck and Focus input; "saved on this device" line by the upload button.
- [ ] Contact email shown (after you set CONTACT_EMAIL).

## Languages
- [ ] Switch EN / FR / AR: Stuck chat phrases and tutor replies follow the language (policies stay English).

## Reply guards (run once with the REAL AI)
- [ ] English question, More help x3: four different hints, all English, each 3 sentences or fewer.
- [ ] Arabic question, More help x3: all Arabic (technical terms in English are fine).
- [ ] Switch language mid-chat (type a full English sentence in an Arabic chat): the next reply is English.
- [ ] Double-tap More help fast: one reply only.
- [ ] If a hint ever repeats, the student never sees it; at worst they see "Try the next step yourself and tap Check my thinking."
- [ ] Replies are not cut off mid-sentence (the 150-token cap). If they are, raise `GUARD.tokens` in `index.html`.
