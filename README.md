# CampusHelp

Whatever you're stuck on at college, someone on campus can help.

**Everything here is simulated.** The college, the students, their timetables, the requests and the credits are all made up. The comparison in the app tests the matching method. It does not show that real students use this.

## What it does

1. **Ask in your own words.** "I'm on crutches. Carry my bag from the library to Block C by 11." The app reads it, and you check the details before it is sent.
2. **Get matched.** The engine finds a volunteer who is free, close, and will still reach their own next class. It tells you why it chose them.
3. **Recover.** If the helper cancels or a closed path breaks a match, the app tries again at once and tells you if nobody else is free.
4. **Get help fast when you're hurt.** The app sends the volunteer who can reach you soonest. You can leave class. Your own ordinary bookings are cancelled if they would delay help.
5. **Be the helper.** Play Dev, a volunteer. Once you start helping, you go straight away if you can reach an injured student first. You can accept or decline ordinary requests that fit your timetable. Your record adds up through the day.
6. **Get coaching.** The same engine finds a student who passed the course, plus a time and public place that suit both of you.
7. **Share notes.** Try sharing your own notes or buying sample notes with pretend credits. Notes and credits stay in this browser.
8. **Look around.** Tap a building, the football ground, the badminton courts or the cafeteria to see what is happening there. The light changes from morning to evening.
9. **Try to beat the matcher.** Match five students with volunteers by hand, then compare. The Proof tab also replays 30 simulated days using four matching methods.

## How the matching works

- `src/engine/campus.ts`: the campus map and shortest walking routes (Dijkstra), with separate step-free routes.
- `src/engine/match.ts` checks which pairs can meet. Each round considers one open request per student. Requests waiting for a volunteer’s reply are held back. The Hungarian algorithm picks the lowest-cost set of matches. Costs include extra walking, waiting and leaving requests unfilled. Injuries get priority.
- For a walk to class, the pair must reach the building three minutes early. Extra walking is the change in the volunteer’s walking time up to their next commitment.
- `src/engine/world.ts`: the simulated day. The same seed always gives the same day.
- The 30-day comparison in `src/engine/bench.ts` replays 1,800 requests. At the default setting, 10 in 100 students volunteer for walks. Matching around timetables fills about 75 in 100 requests, compared with 68 for asking the nearest person. Closest available, greedy with the same costs and CampusHelp finish within one percentage point of each other.
- `src/engine/puzzle.ts`: the five-student puzzle. The rounds are busy moments picked on purpose, and a test checks every possible plan to confirm that none beats the engine's answer.
- `src/ui/play.ts`: the football match, badminton games and cafeteria tables. In longer free gaps, some students go and play.

Requests are read with plain rules and a word list. There is no AI model inside the app.

## Safety choices

- If someone is hurt, the app says to call an ambulance first when it's serious. Volunteers walk with them. They don't treat injuries.
- Helpers carry bags and walk with someone. They don't lift people or visit rooms.
- Coaching only happens in the library, the Learning Commons or the cafeteria.
- Students can ask to be matched only with women.
- People may share only notes they wrote themselves. Buying a note spends pretend credits in this browser only. Nothing is transferred between students.

## Web and phone

- `/` is the laptop version (`src/web`).
- `/mobile.html` is the phone version (`src/mobile`). Phones open it automatically; on a laptop it appears in a phone frame.
- Both share the engine, the map and the screens in `src/ui`.

## Run it

```
npm install
npm run dev
npm test
```

Built with React, TypeScript, Vite and Three.js. It runs fully in the browser. The trees and students were modelled in Blender by a script, `blender/make_assets.py`; the buildings and textures are drawn in code.

## AI use

The app was built with AI coding tools, working from the author's idea and decisions. Claude Code (Anthropic) wrote the first version and the sample notes, planned each later change and reviewed every one. Codex (OpenAI) wrote the Blender script for the trees and students, the faster first load, the request-reading and engine fixes, the phone polish and the first drafts of the docs, and was used for research, critique and code review. The demo video's narration is spoken by Gemini text-to-speech (Google).
