# CampusHelp

A student on crutches needs a step-free walk to class and someone to carry their bag. CampusHelp finds a student going the same way who can still get to their own class on time.

[Live demo](https://kuheli7.github.io/campushelp/) · Cosmo Hacks 2026 · College/University division

## How Meera gets to class

Meera is at the Library. Class starts at 11 am in Block C. On this simulated campus, she can ask for a walk in her own words. She checks the route and time before sending. Her route is always step-free.

**Finding a match.** We check both timetables, including the helper’s walk after dropping off the bag. Meera needs three minutes to get inside before class. Four volunteers fit the opening request.

**Why Fatima?** She’s going to Block C for her own 11 am class. Meeting Meera at 10:43 adds three minutes of walking. They reach the building at 10:50.

**When plans change.** If Fatima cancels, Yash takes over without Meera asking again. Close the ramp in **Campus** and the walk takes nine minutes instead of seven. Arjun can start earlier and arrive at 10:47. If nobody fits, Meera sees **Still looking**.

**Dev’s side.** Dev can accept or decline ordinary walks. He sees what the trip costs him in time. Walking Priya from the Library to the Science Labs adds eight minutes. He can still make his noon class in Block B.

**The campus.** Follow the pair on the map or tap a building to check the walk without stairs. Closing a path changes upcoming routes. Students already walking finish on their original path.

## How it works

A five-student puzzle shows where matching a group helps. Give Manav to Arjun and the shortest available choices can leave Kavya stranded. Give Divya to Arjun and Manav can walk with Kavya. We picked busy moments like this for the puzzle.

We also replayed 30 simulated days with the same students and requests for each method. Each column shows the share of 1,800 requests filled. The setting applies to walks. The totals include injuries and coaching too.

| Walk volunteers | Ask the nearest person | Closest available | Greedy with the same costs | CampusHelp |
| --- | ---: | ---: | ---: | ---: |
| 5 in 100 | 52.2% | 57.2% | 57.0% | 57.7% |
| 10 in 100 | 67.9% | 75.1% | 74.7% | 75.2% |
| 20 in 100 | 79.8% | 89.1% | 88.5% | 88.4% |

At 10 in 100, checking timetables filled about 75 in 100 requests, compared with 68 for asking the nearest person. That baseline waits three minutes for each reply. The three timetable methods finished within one percentage point of each other at every level. Matching everyone together made little difference on ordinary days. These results say nothing about how many real students would ask a stranger for help.

**Also** · Meera can ask a student who passed the course to explain a topic for 30 minutes in the Library, Learning Commons or Cafeteria.

## Try it with friends

The simulated campus shows the idea. A separate page, Try it with friends, runs it with real people on their own phones. An organiser makes a room with real places and the walking minutes between them, including step-free minutes. Classmates join with a four-letter code and a first name. A request goes to the helper whose next class still fits, with the extra walking shown, and both phones share the same walk card. The organiser can download an anonymous log. Only first names are stored, and a room locks after two hours.

## Safety

Helpers carry bags and walk with students. They never lift people, enter private rooms or treat injuries. Students can request women only.

For a serious injury, the app says to call an ambulance first. The fastest available volunteer goes automatically, including Dev if he opted in and can arrive first. An injured student can leave class. The app cancels their ordinary bookings if that gets help there sooner.

## How we built it

We used React 19, TypeScript, Vite and Three.js. A Blender script created the trees and student models. The app runs in the browser. Seed 2031 recreates the opening day.

Dijkstra’s algorithm finds routes with or without stairs. Each matching round considers one open request per student. Requests waiting for a volunteer’s reply sit out. The Hungarian algorithm weighs unfilled requests, extra walking and waiting across the group. Injuries take priority.

## Tests

We test the opening walk, the takeover, the ramp closure and Dev’s offer. We also check every possible assignment in each puzzle and replay all three volunteer levels. The next step is to test both roles with classmates and check routes with students who use step-free paths.

**AI use.** The app was built with AI coding tools, guided by the author’s idea and decisions. Claude Code (Anthropic) wrote the first version, planned each later change and reviewed every one. Codex (OpenAI) wrote the Blender script, the faster first load, the request-reading and engine fixes, the phone polish, the focus on one problem, Try it with friends and the first drafts of the docs, and helped with research, critique and code review. The demo video’s narration is spoken by Gemini text-to-speech (Google). The app itself uses plain rules and a word list to read requests. It contains no AI model.

## Run locally

Run `npm ci` and `npm run dev`. Open `http://127.0.0.1:5188/` or `/mobile.html`. Run `npm test` for the tests, `npm run build` for production and `npx oxlint` for lint checks.
