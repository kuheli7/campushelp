# CampusHelp

You’re Meera, on crutches and looking for a step-free walk to class. A student whose timetable fits walks with you and carries your bag, and still makes their own class.

[Try CampusHelp](https://kuheli7.github.io/campushelp/) on a laptop or phone. The campus, students, timetables and requests are simulated.

## A walk to class

1. **Ask.** Each day starts paused at 10:15 am. Choose **Carry my bag to class** or write your own request. Check the meeting point, destination and time. Meera’s route is always step-free. You can switch tabs without losing your draft.
2. **Match.** The app checks both timetables. The pair must reach the building at least three minutes early. The helper must also have time to reach their next commitment.
3. **See why.** Open **Why Fatima?** Four volunteers fit. Fatima already has an 11 am class in Block C. She can meet Meera at the Library at 10:43 and arrive at 10:50. It adds three minutes to her walk.
4. **Recover.** Choose **Fatima can’t come**. Yash takes over for 10:45–10:52. In **Campus**, close the ramp to Block C. The walk now takes nine minutes instead of seven. Back in **Ask**, Arjun can meet at 10:38 and arrive at 10:47.
5. **Help as Dev.** Choose **Start helping**, **Pause**, then **Skip to the next request**. The clock stays paused at 10:33. Dev can accept or decline Priya’s walk from the Library to the Science Labs. The detour adds eight minutes, and he can still make his noon class in Block B.
6. **Follow the walk.** Preview the route on the map. Tap a building to check the step-free time at Meera’s pace. In **Campus**, follow a request in progress or reopen a path.

## Try it with friends

[Try it with real friends](https://kuheli7.github.io/campushelp/live.html) connects real phones once a [room database is set up](docs/live-setup.md). Without one, the page offers a rehearsal in two windows of one browser. The room stores first names, the places and times entered and any feedback. It locks after two hours, and the organiser deletes it after the trial. The organiser can download a log with names removed, times counted from when the room opened, and only the comments people agreed to share.

An organiser adds real places and the walking minutes between them. For each pair, they say whether the step-free route takes the same time, a different time, or doesn't exist. Classmates join with a four-letter code. The organiser's phone checks both timetables, route access and any women-only preference. If nobody fits yet, it keeps looking until the latest possible start. After a helper accepts, both phones show the agreed walk, and both people confirm meeting and arrival.

This page uses its own simple matcher with the organiser's walking minutes, not the simulated campus's route engine.

## How it works

**Ordinary step-free walks to class.** At 10 walk volunteers in 100, the same 30 simulated days included 346 such requests. Asking the nearest person filled 222, closest available filled 242, greedy filled 248 and CampusHelp filled 249. That’s one more walk than greedy.

“Ask the nearest person” waits three minutes for each reply. Waiting accounts for part of the gap. The other three methods check timetables up front. The walk volunteer setting also scales how many students offer coaching.

**All requests.** Each method sees the same students, timetables and 60 requests per day. These percentages cover all 1,800 requests, including priority walks and coaching.

| Walk volunteers | Ask the nearest person | Closest available | Greedy with the same costs | CampusHelp |
| --- | ---: | ---: | ---: | ---: |
| 5 in 100 | 52.2% | 57.2% | 57.0% | 57.7% |
| 10 in 100 | 67.9% | 75.1% | 74.7% | 75.2% |
| 20 in 100 | 79.8% | 89.1% | 88.5% | 88.4% |

At each setting, the three methods that check timetables up front finished within one percentage point of each other overall. The five-student puzzle shows a deliberately busy moment when matching the group helps. Taking the shortest available detour in each row leaves Kavya without a helper. Matching the five together covers all five. The simulation cannot establish real demand.

**Also** · Choose **Need a topic explained instead?** for a 30-minute session in a public campus space with a student who passed the course.

## Safety

- Volunteers walk with students and carry bags. They never lift people, visit private rooms or treat injuries. Students can ask for women only.
- The app shows “If it's serious, call an ambulance or campus security first.” The student can then ask for a priority step-free walk to the Health Centre. Dev can accept or decline every offer.

## Technology

The app runs in the browser. Both pages share a React 19 interface, a TypeScript engine and a Three.js map. Vite builds both pages. A Blender script makes the trees and student models. The app reads requests with rules and a word list. It uses no AI model.

- [Routes](src/engine/campus.ts) use Dijkstra’s algorithm with a separate search that excludes stairs.
- [Matching](src/engine/match.ts) considers one open request per student in each round. Requests waiting for a volunteer’s reply sit out. The Hungarian algorithm minimises the total cost of unfilled requests, detours and waits.
- [The simulated day](src/engine/world.ts) tracks travel, classes and cancellations. Seed 2031 opens the demo. A [worker](src/ui/bench.worker.ts) runs the comparison separately.

## Tests

`npm test` checks the opening day, timetable conflicts, step-free routes, cancellations and volunteer choices. It also checks the puzzle against every possible assignment and compares fill rates at all three volunteer levels. [The classmate test](docs/classmate-test.md) is a plan for testing with people.

## AI use

The app was built with AI coding tools, working from the author's idea and decisions. Claude Code (Anthropic) wrote the first version, planned each later change and reviewed every one. Codex (OpenAI) wrote the Blender script for the trees and students, the faster first load, the request-reading and engine fixes, the phone polish, the focus on one problem, Try it with friends and the first drafts of the docs, and was used for research, critique and code review. The demo video's narration is spoken by Gemini text-to-speech (Google).

## Run locally

With Node.js and npm installed, run the following commands.

```sh
npm ci
npm run dev
```

Open `http://127.0.0.1:5188/` for the laptop view or `/mobile.html` for the phone view. Small screens open the phone view by default. Use `npm run build` for a production build and `npx oxlint` to lint.
