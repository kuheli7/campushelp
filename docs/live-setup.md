# Set up Try it with friends

Use a **dedicated trial database**. Anyone who knows or guesses a four-letter code can read, change or delete that room. There is no sign-in. The organiser role coordinates the app on one device. It does not provide access control. Share codes only with the consenting group. Use first names, public locations and no medical or identifying details. The database also holds the timetable entries, walk times and any feedback. Comments are visible to anyone who can read the room.

## Connect the phones

1. Sign in to the [Firebase console](https://console.firebase.google.com/). Choose **Create a project**, give it a name and keep the free [Spark plan](https://firebase.google.com/docs/projects/billing/firebase-pricing-plans). Analytics is optional. No web app registration, service account or SDK is needed for the page.
2. Under **Databases & Storage**, open **Realtime Database**, then **Create database**. Choose **Singapore (asia-southeast1)** and **locked mode**, then enable it. See [database setup](https://firebase.google.com/docs/database/web/start) and [regions](https://firebase.google.com/docs/database/locations).
3. In **Realtime Database → Rules**, replace the entire editor with [database.rules.json](../database.rules.json), including the comments, and **Publish**. In the rules playground try unauthenticated reads. An empty `/rooms/WALK` should be allowed, `/rooms` and `/rooms/IO01` denied. A bare string written at `/rooms/WALK` must be denied.
4. In **Data**, copy the database root HTTPS URL, typically `https://PROJECT-default-rtdb.asia-southeast1.firebasedatabase.app`. Leave off `/rooms` and `.json`. Use the database address, not the console address.
5. In the GitHub repository, open **Settings → Secrets and variables → Actions → Variables → New repository variable**. Name it `LIVE_DB_URL`, paste the URL as the value and save. It is a public build setting. Never paste credentials there. See [GitHub’s variable instructions](https://docs.github.com/en/actions/how-tos/write-workflows/choose-what-workflows-do/use-variables).
6. After the page lands on main, run **Actions → Test and deploy → Run workflow** on main or let the merge trigger it. Rebuild after changing the variable. Open `https://OWNER.github.io/REPOSITORY/live.html` on each phone. For local development set `VITE_LIVE_DB_URL` in the shell before `npm run dev`. Without a working URL the labelled two-window option uses browser storage. It cannot connect two phones.
7. Rehearse in a separate room before the [trial](trial.md). Use automatic time on all phones. Keep the organiser’s page visible and awake. Join from two other browsers, decline one offer, make a second request, accept it and reload both phones. Confirm the same meeting point, both check-ins, arrival, both answers, CSV and deletion. Check the console’s Data tab after closing. Do not include rehearsal results in the trial.

## Closing and expiry

Download before closing. **Close room → Delete room** removes the whole room immediately. The browser keeps a random seat identifier so refreshing the same URL in the same browser restores the session. Losing the organiser’s browser storage loses the matching phone. When it sleeps, decisions wait for reconnection and expired offers are checked again.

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

One row per request in posting order. Times use UTC. Durations are minutes from posting to the first match and to both people tapping **I'm here**. A match counts even if later cancelled. The first **We've arrived** records arrival. Negative minutes early mean late. Missing times or answers stay blank. Checks count distinct available helpers considered. Declines include timeouts and pauses on an offer. Cancellations after accepting are separate from declines. The CSV excludes name fields and masks participant names in comments. Inspect comments before sharing as free text can still identify someone.
