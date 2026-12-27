# CampusHelp

Meera is on crutches and needs a step-free walk to class. CampusHelp finds a student going her way who can carry her bag and still make their own class.

[Try CampusHelp](https://kuheli7.github.io/campushelp/) on a laptop or phone. The campus, students, timetables and requests are simulated.

## A walk to class

1. **Ask.** Start at 10:15 am. Choose **Carry my bag to class** or write your own request. Check the meeting point, destination and time. Meera’s route is always step-free.
2. **Match.** The app checks both timetables. The pair must reach the building at least three minutes early. The helper must also have time to reach their next commitment.
3. **See why.** Open **Why Fatima?** Four volunteers fit. Fatima already has an 11 am class in Block C. She can meet Meera at the Library at 10:43 and arrive at 10:50. It adds three minutes to her walk.
4. **Recover.** Choose **Fatima can’t come**. Yash takes over. In **Campus**, close the ramp to Block C. The longer route needs an earlier start. Back in **Ask**, Arjun can meet at 10:38. If nobody fits, the request stays open until time runs out.
5. **Help as Dev.** Start helping, then skip to the next request. Dev can see the extra walking and his next class before accepting or declining a walk.
6. **Follow the walk.** Preview the route on the map. Tap a building to check the step-free walking time from Meera’s location. In **Campus**, follow a request in progress or reopen a path.

## Try it with friends

The simulated campus shows the idea. [Try it with friends](https://kuheli7.github.io/campushelp/live.html) runs it with real people on their own phones. An organiser makes a room with real places on their campus and the walking minutes between them, including step-free minutes. Classmates join with a four-letter code and a first name. Someone asks for a walk, and the helper whose next class still fits gets the offer, with the extra walking shown. Both phones then share the same walk card. The organiser can download an anonymous log of what happened. Only first names are stored, and a room locks after two hours. Setup is in [docs/live-setup.md](docs/live-setup.md).

## How it works

Try the five-student puzzle. Picking the shortest available detour for each student in order leaves Kavya without a helper. Matching the five together can cover all five. These busy moments were chosen on purpose.

The comparison replays 30 simulated days for each method. These are the percentages of 1,800 requests filled at each volunteer level. The mix includes walks, injuries and coaching. The setting controls how many students volunteer for walks.

| Walk volunteers | Ask the nearest person | Closest available | Greedy with the same costs | CampusHelp |
| --- | ---: | ---: | ---: | ---: |
| 5 in 100 | 52.2% | 57.2% | 57.0% | 57.7% |
| 10 in 100 | 67.9% | 75.1% | 74.7% | 75.2% |
| 20 in 100 | 79.8% | 89.1% | 88.5% | 88.4% |

Asking the nearest person allows three minutes for each reply. The other methods check timetables up front. At 10 in 100, they filled about 75 in 100 requests, compared with 68 for asking the nearest person. Across all three levels the timetable methods finished within one percentage point of each other. Assigning everyone together added little on ordinary days. The simulation cannot establish real demand.

**Also** · Choose **Need a topic explained instead?** for a 30-minute session in a public campus space with a student who passed the course.

## Safety

- Volunteers walk with students and carry bags. They never lift people, visit private rooms or treat injuries. Students can ask for women only.
- If someone is hurt, the app says to call an ambulance first if it’s serious. It sends the volunteer who can arrive soonest. Starting as Dev opts him into automatic injury dispatch.
- The injured student can leave class. The app cancels their ordinary bookings only if that gets help there sooner.

## Technology

The app runs in the browser. Both pages share a React 19 interface, a TypeScript engine and a Three.js map. Vite builds both pages. A Blender script makes the trees and student models. The app reads requests with rules and a word list. It uses no AI model.

- [Routes](src/engine/campus.ts) use Dijkstra’s algorithm with a separate search that excludes stairs.
- [Matching](src/engine/match.ts) considers one open request per student in each round. Requests waiting for a volunteer’s reply sit out. The Hungarian algorithm minimises the total cost of unfilled requests, detours and waits. Injuries take priority.
- [The simulated day](src/engine/world.ts) tracks travel, classes and cancellations. Seed 2031 opens the demo. A [worker](src/ui/bench.worker.ts) runs the comparison separately.

## Tests

`npm test` checks the opening day, timetable conflicts, step-free routes, cancellations and injury priority. It also checks the puzzle against every possible assignment and compares fill rates at all three volunteer levels. [The classmate test](docs/classmate-test.md) is a plan for testing with people.

## AI use

The app was built with AI coding tools, working from the author's idea and decisions. Claude Code (Anthropic) wrote the first version, planned each later change and reviewed every one. Codex (OpenAI) wrote the Blender script for the trees and students, the faster first load, the request-reading and engine fixes, the phone polish, the focus on one problem, Try it with friends and the first drafts of the docs, and was used for research, critique and code review. The demo video's narration is spoken by Gemini text-to-speech (Google).

## Run locally

With Node.js and npm installed, run the following commands.

```sh
npm ci
npm run dev
```

Open `http://127.0.0.1:5188/` for the laptop view or `/mobile.html` for the phone view. Small screens open the phone view automatically. Use `npm run build` for a production build and `npx oxlint` to lint.
