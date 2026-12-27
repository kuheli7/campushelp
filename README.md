# CampusHelp

Whatever you're stuck on at college, someone on campus can help.

**Everything here is simulated.** The college, the students, their timetables, the requests and the credits are all made up. The comparison in the app tests the matching method. It does not show that real students use this.

## What it does

1. **Ask in your own words.** "I'm on crutches. Carry my bag from the library to Block C by 11." The app reads it, and you check the details before it is sent.
2. **Get matched.** The engine finds a volunteer who is free, close, and will still reach their own next class. It tells you why it chose them.
3. **Recover.** If the helper cancels or a path closes, it finds someone else straight away.
4. **Get help fast when you're hurt.** Whoever can arrive soonest is sent, and volunteers agree to go further than usual. You can leave a class to get help.
5. **Be the helper.** Play Dev, a volunteer. You are only asked when a request fits your timetable, you can always say no, and your record adds up through the day.
6. **Get coaching.** The same engine finds a student who passed the course, plus a time and public place that suit both of you.
7. **Share notes.** Seniors donate their own notes, or sell them for pretend credits.
8. **Look around.** Tap a building, the football ground, the badminton courts or the cafeteria to see what is happening there. The light changes from morning to evening.
9. **Try to beat the matcher.** Match five students with volunteers by hand, then compare. The Proof tab also replays 30 simulated days using three matching methods.

## How the matching works

- `src/engine/campus.ts`: the campus map and shortest walking routes (Dijkstra), with separate step-free routes.
- `src/engine/match.ts`: checks which pairs of students can really meet, then uses the Hungarian algorithm to choose the best set of matches for all open requests. It fills as many requests as it can first, then keeps extra walking short.
- `src/engine/world.ts`: the simulated day. The same seed always gives the same day.
- `src/engine/bench.ts`: the comparison.
- `src/engine/puzzle.ts`: the five-student puzzle. The rounds are busy moments picked on purpose, and a test checks every possible plan to confirm that none beats the engine's answer.
- `src/ui/play.ts`: the football match, badminton games and cafeteria tables. In longer free gaps, some students go and play.

Requests are read with plain rules and a word list. There is no AI model inside the app.

## Safety choices

- If someone is hurt, the app says to call an ambulance first when it's serious. Volunteers walk with them. They don't treat injuries.
- Helpers carry bags and walk with someone. They don't lift people or visit rooms.
- Coaching only happens in the library, the Learning Commons or the cafeteria.
- Students can ask to be matched only with women.
- People may share only notes they wrote themselves.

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

Claude Code (Anthropic) wrote most of the code and the sample notes, working from the author's idea and decisions. Codex (OpenAI) wrote the Blender script for the trees and students, and was used for research, critique and code review.
