# FlagJanitor demo video: captions and script

**File:** `submission/FlagJanitor_Demo.mp4` · **Length:** 2:42 · **Resolution:** 1440×900, H.264, 30 fps · **Audio:** none (on-screen captions instead of synthetic narration)

## How it was recorded

- The **real FlagJanitor application**: a production build (`npm run build`, then `npm start`) in **demo mode**, running locally.
- Recorded with Playwright's built-in screen recorder in headless Chrome, then converted to MP4 with FFmpeg. Nothing is animated or mocked up: every screen is the running app, and every click is a real interaction.
- Demo data was fresh for the recording (a new browser profile, equivalent to **Reset demo data**).
- Added on top of the app: a caption bar and a visible cursor (the headless recorder doesn't draw the system cursor), plus an opening and a closing title card.
- **Not shown or claimed:** no real GitHub pull request, no real Flagsmith project, no AI model. The PR in the video is the simulated demo PR, labelled "Demo PR, not created on GitHub" on screen.

## Sequence

1. Opening title: the feature-flag technical-debt problem
2. Dashboard in demo mode, then the **Safety Gate**: proceed / withheld / not enough evidence
3. **Dependency Detective** for `legacy_search_v1`: `route.ts → GET` and *why it matters*
4. **Evidence Intelligence**: supporting, contradicting, missing
5. **Risk preview**: High, and Unknown is never Low
6. **Proposal review**: generate, same risk on the review, GitHub-style diff, exclude `SearchBox.tsx`
7. **Explicit approval** of the remaining 3 files
8. **Demo PR**: confirm the exact files, result labelled as simulated
9. **Impact report**: PR created, *not merged*; 7 of 9 references addressed
10. Closing title

## Captions (as shown, with timestamps)

| Time | Section | Caption |
|---|---|---|
| 0:00 | Title (card) | FlagJanitor: evidence-based feature-flag cleanup, with developers in control. |
| 0:09 | Demo mode | Running the real app on labelled sample data. Nothing here touches GitHub or Flagsmith. |
| 0:15 | Safety Gate | Three decisions from real classifications: proceed to review, withheld, or not enough evidence. |
| 0:20 | Safety Gate | legacy_search_v1 can proceed, but only to human review. Nothing is removed automatically. |
| 0:25 | Safety Gate | maintenance_mode is disabled, yet used in request middleware, so cleanup is withheld. |
| 0:31 | Safety Gate | experiment_pricing_ab: inconclusive evidence is never treated as permission to delete. |
| 0:38 | Dependency Detective | A direct-reference map: the flag, the 4 files that read it, and the functions inside them. |
| 0:45 | route.ts → GET | Selecting GET lights up its path and shows the exact lines. |
| 0:51 | Why it matters | Server-side code inside a condition: removing the flag deletes a branch in a request handler. |
| 0:59 | Evidence | Supporting: disabled for 147 days, and it guards a superseded code path. |
| 1:04 | Evidence | Contradicting: 9 references still in code, and it was evaluated today. |
| 1:08 | Evidence | Missing: the scan was incomplete. What FlagJanitor doesn't know is shown, never hidden. |
| 1:16 | Risk preview | What could break? High: a server route, conditional branches and an incomplete scan. |
| 1:21 | Risk preview | Coarse bands only. Anything the scan couldn't establish is Unknown, never Low. |
| 1:29 | Proposal | Generate a cleanup proposal. It is a diff to review, not a change. |
| 1:34 | Proposal review | The review shows the same risk assessment as the finding: High. |
| 1:40 | Proposal review | A GitHub-style diff for every file. Nothing has been applied to the repository. |
| 1:46 | Developer control | Exclude SearchBox.tsx: the UI change will go in a separate pull request. |
| 1:53 | Approval | Explicit approval of exactly 3 files. It changes no code, no flag and opens no PR. |
| 2:01 | Pull request | Review the PR text and the 3 locked, approved files, then confirm. |
| 2:06 | Pull request | A final confirmation lists the exact files. PRs are opened, never merged. |
| 2:11 | Demo PR | Simulated in demo mode: labelled “Demo PR, not created on GitHub”. Nothing was sent to GitHub. |
| 2:19 | Impact report | Proposed, approved, PR created, but not merged. Merged is shown only when GitHub confirms it. |
| 2:25 | Impact report | 7 of 9 references addressed. The 2 in the excluded file remain, so the flag stays in Flagsmith for now. |
| 2:30 | Closing (card) | Evidence-based cleanup decisions. Developers stay in control. |

## To play

Open the file in any video player. On Windows, from the project folder: `start submission\FlagJanitor_Demo.mp4`
