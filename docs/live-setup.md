# Set up Try it with friends

Without a database URL, the main action is **Try it in two windows on this computer**. Use two windows in the same browser. Create a room in one, choose **Join as a student** there and open the invite in the other. This uses browser storage. Separate phones need the database below.

### Before anyone joins

> Real people. This room stores first names, the places and times you enter, and any feedback. It locks after 2 hours, and the organiser deletes it when the trial ends.
>
> By joining you agree to this for the trial.

Use a **dedicated trial database** and share codes only with consenting classmates. Use public meeting places and leave medical and identifying details out of comments. The room also stores the two matching choices as booleans, offer responses and each person's check-in and arrival times.

Only the organiser’s phone shows the board, everyone’s status and the CSV download. Helpers see their own timetable and walks offered to them. Askers see their own request and the accepted helper’s first name. **These limits apply to the page.** Without sign-in, the Firebase rules cannot hide room data per person. Anyone who knows or guesses the code can read, change or delete that room, including comments left out of the report.

## Connect the phones

1. Sign in to the [Firebase console](https://console.firebase.google.com/). Choose **Create a project**, give it a name and keep the free [Spark plan](https://firebase.google.com/docs/projects/billing/firebase-pricing-plans). Analytics is optional. No web app registration, service account or SDK is needed for the page.
2. Under **Databases & Storage**, open **Realtime Database**, then **Create database**. Choose **Singapore (asia-southeast1)** and **locked mode**, then enable it. See [database setup](https://firebase.google.com/docs/database/web/start) and [regions](https://firebase.google.com/docs/database/locations).
3. In **Realtime Database → Rules**, replace the entire editor with [database.rules.json](../database.rules.json), including the comments, and **Publish**. In the rules playground try unauthenticated reads. An empty `/rooms/WALK` should be allowed, `/rooms` and `/rooms/IO01` denied. A bare string written at `/rooms/WALK` must be denied.
4. In **Data**, copy the database root HTTPS URL, typically `https://PROJECT-default-rtdb.asia-southeast1.firebasedatabase.app`. Leave off `/rooms` and `.json`. Use the database address, not the console address.
5. In the GitHub repository, open **Settings → Secrets and variables → Actions → Variables → New repository variable**. Name it `LIVE_DB_URL`, paste the URL as the value and save. It is a public build setting. Never paste credentials there. See [GitHub’s variable instructions](https://docs.github.com/en/actions/how-tos/write-workflows/choose-what-workflows-do/use-variables).
6. After the page lands on main, run **Actions → Test and deploy → Run workflow** on main or let the merge trigger it. Rebuild after changing the variable. Open `https://OWNER.github.io/REPOSITORY/live.html` on each phone. For local development set `VITE_LIVE_DB_URL` in the shell before `npm run dev`. If the configured database is unreachable, check the URL, published rules and connection.
7. Use automatic date and time on all phones. Start a fresh rehearsal room with the updated rules. Keep the organiser's tab visible and awake. Follow the checks below before the [classmate trial](trial.md). Keep rehearsal data separate.

## Set up and rehearse a walk

1. Name two to six places. Enter ordinary walking minutes in both directions as one estimate per pair. Explicitly choose **Step-free takes the same time**, **Step-free takes __ minutes** with a measured time, or **No step-free route**. Use whole minutes from 1 to 120. Check the actual paths with the group.
2. Join as an asker before the helpers. Try **No stairs** on a blocked pair. The form should explain the problem without posting a request. On a valid pair, post with a deadline today inside the room’s lifetime. The latest start is the deadline minus the shared walk and a three-minute buffer. With no suitable helper, the request waits until then. It can still match at the cutoff.
3. Join as a helper with current location, next class and start time. **Women helpers only** restricts offers to helpers who voluntarily tick **I'm a woman** at join or when editing their timetable. The choice is self-reported. An unticked box does not identify anyone's gender. For **No stairs**, the approach, shared walk and onward trip to class must all have step-free paths and use their step-free times.
4. Try a timetable that cannot fit the walk, then change it or resume helping. The organiser checks updates and runs a check every second. Among available helpers who can meet both times, the smallest extra walk wins, then the earliest meeting. Decline with **Not now** and have another suitable helper join. The same request should reach them. An offer lasts up to 90 seconds. A decline or timeout skips that person for this request. Pausing makes them unavailable until they resume.
5. During an offer, take the organiser offline for more than 90 seconds. The organiser writes a heartbeat every 10 seconds. When the last one is older than 30 seconds, participants see “Matching is paused: the organiser's phone is offline.” The reply clock stops during the pause. Reopen the same tab or URL in the same browser. The first returning heartbeat rechecks both timetables, honours pending replies that still fit and restores remaining reply time. Class times and the request deadline stay fixed.
6. Accept, reload both student phones and check the same meeting point. Each person taps **I'm here** at the meeting point. Arrival controls appear only after both have checked in. At the destination both must tap **We've arrived**, or the second person can tap **Yes, we've arrived**. Check that the board counts zero arrivals after one tap and one after both. Test optional feedback with one approved comment and one unapproved comment, then verify the CSV and deletion.

## Closing and expiry

Download before closing. At the end of the trial, the organiser chooses **Close room → Delete room** to remove the whole room immediately. Verify removal in **Realtime Database → Data → rooms**. The browser stores the room role and seat so refreshing the same URL restores the session. Clearing the organiser’s browser storage loses the matching role.

[Firebase rules](https://firebase.google.com/docs/database/security/core-syntax) block client reads and writes at two hours. They cannot schedule a deletion. Open pages attempt deletion five seconds before that cutoff to allow for network delay. If all pages are asleep, offline or closed, inaccessible data can remain. Check **Realtime Database → Data → rooms** after the trial and delete any leftover trial node as the project owner. For the local rehearsal, an expired room is also removed on next access.

### Independent cleanup for sleeping phones

For unattended deletion, set up a private [Apps Script](https://script.google.com/) as the Firebase project owner before inviting classmates. Use a dedicated trial database only. In **Project Settings**, show the manifest. In `appsscript.json` add the following top-level [OAuth scopes](https://developers.google.com/apps-script/concepts/scopes) alongside the existing keys.

```json
"oauthScopes": [
  "https://www.googleapis.com/auth/script.external_request",
  "https://www.googleapis.com/auth/firebase.database",
  "https://www.googleapis.com/auth/userinfo.email"
]
```

Paste this in `Code.gs`, replacing the sample root with the same database URL. Keep the script private. It uses the owner's short-lived [OAuth token](https://firebase.google.com/docs/database/rest/auth). It never sends a credential to the page.

```js
function clearExpiredTrials() {
  const db = 'https://PROJECT-default-rtdb.asia-southeast1.firebasedatabase.app'
  const headers = { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }
  const response = UrlFetchApp.fetch(db + '/rooms.json', { headers })
  const rooms = JSON.parse(response.getContentText()) || {}
  for (const [code, room] of Object.entries(rooms)) {
    if (!/^[A-HJ-NP-Z]{4}$/.test(code) || !Number.isFinite(room.createdAt)) continue
    if (Date.now() - room.createdAt < 7200000) continue
    const url = db + '/rooms/' + code + '.json'
    const check = UrlFetchApp.fetch(url, { headers: { ...headers, 'X-Firebase-ETag': 'true' } })
    if (JSON.parse(check.getContentText())?.createdAt !== room.createdAt) continue
    const etag = check.getAllHeaders().ETag || check.getAllHeaders().Etag
    if (!etag) throw new Error('Missing ETag')
    UrlFetchApp.fetch(url, { method: 'delete', headers: { ...headers, 'if-match': etag } })
  }
}
```

Run once, review the requested permissions and confirm it succeeds. In **Triggers → Add trigger**, choose `clearExpiredTrials`, **Time-driven → Minutes timer → Every minute**. Check **Executions** and test with a closed-tab rehearsal room left for two hours. [Scheduled triggers](https://developers.google.com/apps-script/guides/triggers/installable) can run late. Removal happens on the first successful sweep after expiry. If authorisation or cleanup fails, remove the room in the console. Disable the trigger and lock the database after the trial.

## Reading the export

The CSV has **names removed** and one row per posted request, in posting order. Refused attempts never enter it. Times are minutes since the room opened. Missing times and answers stay blank.

- `posted_min`, `deadline_min` and `matched_min` mark posting, deadline and first match. A match still counts if later cancelled. `minutes_to_match` and `minutes_to_meeting` measure elapsed minutes from posting. Checks count distinct available helpers considered. Declines include timeouts. Pauses and cancellations are separate.
- `asker_here_min`, `helper_here_min`, `asker_arrived_min` and `helper_arrived_min` record the pair’s individual taps. The later check-in confirms meeting. Only two subsequent arrival confirmations count as a completed walk. Negative `minutes_early` means late.
- Compare `estimated_walk_min` for the shared route with `actual_walk_min` from confirmed meeting to confirmed arrival. This excludes walking to the meeting point and onward to class.
- Each writer chooses **OK to share this comment with the organiser's report** separately. Only checked comments enter the CSV. The export omits name fields and masks participant names in shared comments. Free text and timing can still identify people. Review the file before reporting, share only group results and delete the file afterwards.
