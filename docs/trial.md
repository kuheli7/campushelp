# CampusHelp · one walk in 45 minutes

Invite 6–10 classmates plus an organiser. Meet in daylight at a familiar public spot. Choose a short route to a teaching block with a checked step-free option. Everyone should be uninjured. Use a light bag and walk normally. No carrying people, rushing or pretending to have an injury. Stop if the path feels unsafe or anyone needs to leave.

## 0–5 minutes · ask first

Read aloud before anyone joins.

> We’re testing whether a classmate can carry your bag on the way to class and still get to their own class. Taking part is optional. You can decline, cancel, stop or skip questions without explaining.
>
> Real people. This room stores first names, the places and times you enter, and any feedback. It locks after 2 hours, and the organiser deletes it when the trial ends.
>
> The room also records the matching choices, replies and confirmation times. Anyone with the code can read or change the room, including comments. Leave out names and personal details. I’ll download a CSV with names removed. Only comments you approve go into it. I’ll check deletion, share only group results and delete the file after reporting.
>
> By joining you agree to this for the trial.

Ask individually whether everyone agrees. Leave out anyone who hasn’t agreed. No photos or recordings.

## 5–12 minutes · set up

- Follow [live setup](live-setup.md) beforehand. Without a database, use the two-window option on one computer to practise. For the trial use separate phones with automatic time. Check that none says **This computer only**. Start a fresh room, share its code privately and keep the organiser’s page visible and awake.
- Agree on exact meeting points. Enter ordinary walking minutes for each pair of places, including helpers’ next buildings. Choose the same step-free time, a measured step-free time or **No step-free route** for each pair. Try **No stairs** on a blocked pair if available and record the refusal separately. Never attempt that route.
- Only the organiser should see the board. Askers should see just their own request and the accepted helper’s first name. Helpers should see only walks offered to them. These display limits do not restrict database access.
- Let askers choose **Women helpers only** freely. Only helpers who voluntarily tick **I'm a woman** can receive those offers. Both choices are stored as true or false. Do not ask anyone to disclose their choice or change it for the test.

## 12–34 minutes · walk

Stagger the pairs. Count every posted request, including ones with no match. Agree in advance which volunteer is willing to demonstrate a decline. Record that planned action separately from spontaneous declines.

1. Have an asker post before any suitable helper joins. Others can pause. Use a real deadline and **No stairs** if wanted. The waiting message should give the latest possible start, the deadline less the shared walking time and three minutes. Note the estimate.
2. Include **one helper who can't make it** because their real next class starts too soon. Check they receive no offer and the request stays open. For a step-free request, check the helper’s approach and onward routes as well. Never ask anyone to risk missing class.
3. Include **one declined offer**. A suitable volunteer joins and taps **Not now**. Have another eligible helper join, resume or correct their timetable. Check the original request reaches them without reposting. Matching also retries every second. If time runs out, record the unfilled request. Never rush to turn it into a success.
4. During a pending offer, briefly take the organiser offline in a controlled check while everyone is stationary. Heartbeats run every 10 seconds. After more than 30 seconds without one, verify the pause banner on both phones and the held offer. Reconnect in the same browser. Check the remaining reply time returns if both timetables still fit. Record any interruption. The real deadlines still apply.
5. If a helper accepts, compare the first names and meeting point on both phones. Both tap **I'm here** when they meet. Confirm arrival is unavailable after just one check-in. Walk together. At the destination one taps **We've arrived** and the other taps **Yes, we've arrived** or **We've arrived**. Check the board counts the walk only after both confirmations.
6. Let each person answer or skip the feedback questions on their own phone. The checkbox **OK to share this comment with the organiser's report** controls inclusion in the CSV. Ask helpers afterwards whether they reached their next class on time. Mark unknowns. The app only predicts this leg.

## 34–45 minutes · count and close

Download the CSV with names removed before **Close room → Delete room**. Check the row count against the board and confirm deletion in Firebase. The two-hour lock alone does not guarantee deletion. Inspect approved comments for identifying details before sharing any summary.

Record **estimated versus actual walking time** for each posted request in CSV order. Times for each person's taps are minutes since the room opened. Compare `estimated_walk_min` with `actual_walk_min`, measured from the later meeting tap to the later arrival tap. Record actual minus estimated minutes, with positive values for longer walks. Leave actual and difference blank for incomplete walks.

| Row | Estimate (min) | Actual (min) | Difference (min) | Outcome or interruption | Helper on time? |
| --- | ---: | ---: | ---: | --- | --- |
| 1 | | | | | |

Report people, pairs, attempts, refusals, posted requests, declines or timeouts, matches, cancellations, unfilled requests, confirmed arrivals and on-time arrivals with denominators. Give median posting-to-match and posting-to-meeting times and walking-time differences with counts observed. Count Yes, Maybe, No and missing answers by role. Include failures, planned checks, reconnections and negative feedback. Keep rehearsals separate. A small convenience sample on one route with an organiser and willing partners cannot establish campus-wide uptake, accessibility, safety or reliability. If nobody completed a walk, say so.
