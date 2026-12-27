# CampusHelp

Live demo: https://kuheli7.github.io/campushelp/

Video: LINK

## Inspiration

Meera is on crutches. She has a bag to carry, a class in Block C at eleven and a choice between stairs and a longer walk. Who else in the library is heading her way?

That question inspired CampusHelp for the “Tech for Student & Community Life” theme at Cosmo Hacks 2026. The idea is to make it easier to ask for a small favour, even when you don’t know the person who could help.

## What it does

CampusHelp runs in the browser. The college, students, timetables, requests and credits are all simulated.

As Meera, you describe what you need in your own words. You can correct the meeting point, destination and deadline or choose to match only with women. Meera is on crutches, so her route is always step-free. The map previews the walk. For class, you arrive at the building at least three minutes early. Once you send the request, you can see who’s coming and why the trip fits their day.

As Dev, a volunteer, you can see how much extra walking a request involves before you say yes or no.

Back in Ask, Meera can arrange coaching with a student who knows the topic. They meet in the library, the Learning Commons or the cafeteria. You can also share your own notes or buy sample notes with pretend credits. Notes and credits stay in this browser only. Nothing is transferred between students.

## How we built it

A seed generates the same simulated day each time. Students have classes and places they spend their breaks. Requests come from gaps in their timetables. A Blender script created the trees and student models. Code draws the buildings and textures.

Dijkstra’s algorithm finds the shortest walking routes, including separate step-free routes. We check whether both students can meet, finish in time and reach their next commitments. Each round considers one open request per student. Requests waiting for a volunteer’s reply are held back. The Hungarian algorithm picks the set of matches with the lowest total cost.

When someone is hurt, the app looks for the volunteer who can reach them soonest. It cancels their own ordinary bookings if those would delay help. For other requests, the aim is to help as many people as possible, then keep detours and waits short.

The Proof tab turns a deliberately busy moment into a puzzle. You assign volunteers to five students by hand. A background worker also replays the same 30 simulated days for four methods. They are Ask the nearest person, Closest available, Greedy with the same costs and CampusHelp.

At the default setting, 10 in 100 students volunteer for walks. Across 1,800 requests, matching around timetables fills about 75 in 100, compared with 68 for asking the nearest person. The three methods that check timetables finish within one percentage point of each other.

**AI use.** The app was built with AI coding tools, guided by the author’s idea and decisions. Claude Code (Anthropic) wrote the first version and the sample notes, planned each later change and reviewed every one. Codex (OpenAI) wrote the Blender script, the faster first load, the request-reading and engine fixes, the phone polish and the first drafts of the docs, and helped with research, critique and code review. The demo video’s narration is spoken by Gemini text-to-speech (Google). The app itself uses plain rules and a word list to read requests. It contains no AI model.

## Challenges we ran into

A volunteer can be free for the whole walk and still miss class afterwards. We had to count the trip from the drop-off point to the next lecture. Closing a ramp raised another problem. The app has to reconsider upcoming walks while letting people already on their way finish their route.

## Accomplishments we're proud of

If a helper cancels, Meera keeps her request. The app rules out that volunteer and looks again straight away. She can see who’s taking over without typing another word. If nobody else is free, the app tells her.

## What we learned

The first puzzle shows how a sensible choice for one student can leave another with nobody. The longer replay lets us compare requests filled, extra walking and time to find a match. It can’t tell us whether students would feel comfortable asking a stranger for help.

## What's next

We’ll ask classmates to try both roles and show us where they hesitate. We’d also like to walk the routes with students who use step-free paths before adapting the map to a real campus.

## Built with

React, TypeScript, Vite, Three.js and Blender.
