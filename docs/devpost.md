# CampusHelp

Imagine you’re Meera, on crutches and looking for a step-free walk to class. A student whose timetable fits walks with you and carries your bag, and still makes their own class.

[Live demo](https://kuheli7.github.io/campushelp/) · Cosmo Hacks 2026 · College/University division

## How Meera gets to class

The simulated day starts paused at 10:15 am. Meera is at the Library. Class starts at 11 am in Block C. She can ask for a walk in her own words and check the route and time before sending. Her route is always step-free.

**Finding a match.** We check both timetables, including the helper’s walk after dropping off the bag. Meera needs three minutes to get inside before class. Four volunteers fit the opening request.

**Why Fatima?** She’s going to Block C for her own 11 am class. Meeting Meera at 10:43 adds three minutes of walking. They reach the building at 10:50.

**When plans change.** If Fatima cancels, Yash takes over for 10:45–10:52 without Meera asking again. Close the ramp in **Campus** and the walk takes nine minutes instead of seven. Arjun can start at 10:38 and arrive at 10:47. If nobody fits, Meera sees **Still looking**.

**Dev’s side.** At 10:33 am Dev gets an offer to walk Priya from the Library to the Science Labs, 10:35–10:39. It adds eight minutes of walking to his day. He can still make his noon class in Block B. He can accept or decline every offer.

**The campus.** Follow the pair on the map or tap a building to check the step-free time at Meera’s pace. Closing a path can change upcoming routes. Students already walking finish on their original path.

## How it works

How many ordinary step-free walks to class did each method fill? At 10 walk volunteers in 100, the simulation generated 346 of those walks in 30 days. Asking the nearest person filled 222, closest available filled 242, greedy filled 248 and CampusHelp filled 249.

“Ask the nearest person” waits three minutes for each reply. That wait explains part of the gap. The other methods check timetables up front. The walk volunteer setting also scales how many students offer coaching.

The table covers all 1,800 requests in the same replay, including priority walks and coaching. Each method gets the same students, timetables and requests.

| Walk volunteers | Ask the nearest person | Closest available | Greedy with the same costs | CampusHelp |
| --- | ---: | ---: | ---: | ---: |
| 5 in 100 | 52.2% | 57.2% | 57.0% | 57.7% |
| 10 in 100 | 67.9% | 75.1% | 74.7% | 75.2% |
| 20 in 100 | 79.8% | 89.1% | 88.5% | 88.4% |

The three methods that check timetables up front finished within one percentage point of each other overall at every level. At 10 in 100, CampusHelp filled just one more ordinary step-free walk than greedy. These results can’t tell us how many real students would ask a stranger for help.

The five-student puzzle shows a deliberately busy moment when matching a group helps. Give Manav to Arjun and the shortest available choices can leave Kavya stranded. Give Divya to Arjun and Manav can walk with Kavya.

**Also** · A student who passed the course can explain a topic in a 30-minute session on campus.

## Try it with friends

[Try it with real friends](https://kuheli7.github.io/campushelp/live.html) connects real phones once a room database is set up. Without one, the page offers a rehearsal in two windows of one browser. The room stores first names, the places and times entered and any feedback. It locks after two hours, and the organiser deletes it after the trial. The organiser can download a log with names removed, times counted from when the room opened, and only the comments people agreed to share.

An organiser adds real places and the walking minutes between them. For each pair, they say whether the step-free route takes the same time, a different time, or doesn't exist. Classmates join with a four-letter code. The organiser's phone checks both timetables, route access and any women-only preference. If nobody fits yet, it keeps looking until the latest possible start. After a helper accepts, both phones show the agreed walk, and both people confirm meeting and arrival.

This page uses its own simple matcher with the organiser's walking minutes, not the simulated campus's route engine.

## Safety

Helpers carry bags and walk with students. They never lift people, enter private rooms or treat injuries. Students can request women only.

The app shows “If it's serious, call an ambulance or campus security first.” The student can then request a priority step-free walk to the Health Centre.

## How we built it

We used React 19, TypeScript, Vite and Three.js. A Blender script created the trees and student models. The app runs in the browser. Seed 2031 recreates the opening day.

Dijkstra’s algorithm finds routes with or without stairs. Each matching round considers one open request per student. Requests waiting for a volunteer’s reply sit out. The Hungarian algorithm weighs unfilled requests, extra walking and waiting across the group.

## Tests

We test the opening walk, the takeover, the ramp closure and Dev’s offer. We also check every possible assignment in each puzzle and replay all three volunteer levels. The next step is to test both roles with classmates and check routes with students who use step-free paths.

**AI use.** The app was built with AI coding tools, guided by the author’s idea and decisions. Claude Code (Anthropic) wrote the first version, planned each later change and reviewed every one. Codex (OpenAI) wrote the Blender script, the faster first load, the request-reading and engine fixes, the phone polish, the focus on one problem, Try it with friends and the first drafts of the docs, and helped with research, critique and code review. The demo video’s narration is spoken by Gemini text-to-speech (Google). The app itself uses plain rules and a word list to read requests. It contains no AI model.

## Run locally

Run `npm ci` and `npm run dev`. Open `http://127.0.0.1:5188/` or `/mobile.html`. Run `npm test` for the tests, `npm run build` for production and `npx oxlint` for lint checks.
