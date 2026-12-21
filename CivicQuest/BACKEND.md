# CivicQuest backend MVP

The API is an Express service backed by SQLite. It stores uploaded quest/proof images in `uploads/` and stores their URLs in the database. Both directories are intentionally ignored by Git.

## Run locally

1. Install the local detector once: `python -m pip install -r ai_service/requirements.txt`.
2. Run `npm run ai` (local models live under `models/`). This service is required for both issue reports and proof verification.
3. In a second terminal, run `npm run server`.
4. Start the frontend in a third terminal with `npm run dev`.
5. The API base URL is `http://localhost:4000` by default. Change the frontend URL with `VITE_API_BASE_URL` when deployed.

Both entry points check the configured port before launching. If a healthy CivicQuest service is already running, the command prints a reuse message and exits successfully instead of starting a duplicate. If another application owns the port, stop that application or choose a free `PORT` / `YOLO_PORT`; if you change the API port, also set `VITE_API_BASE_URL` for the frontend.

When a user creates a civic quest, the Express API sends its uploaded image to the local AI service. Road damage uses the supplied pothole detector; garbage, tree, and drainage categories use their configured model paths. A category mismatch is rejected. If the required model is unavailable, the API returns an actionable `503` and does not create a quest or award XP. Configure `YOLO_SERVICE_URL` if deploying the AI service separately.

Garbage and road damage completion proofs are checked locally against the original report: the issue must be detected in the original photo, absent from the completion photo, and the scene must pass visual feature matching. The API also checks the proof GPS against the quest location. Tree, drainage, and other categories use the optional vision provider configured with `OPENAI_API_KEY` and `VISION_MODEL`. Without the local AI service (for garbage/road damage) or provider key (for the remaining categories), verification returns an actionable error and XP is not awarded.

Tree records retain initial evidence and later GPS/visual verification submissions. Water observations retain location and time so only repeated nearby observations can become persistent stagnation evidence. All quest lists are ordered by impact score, with added priority for hazards, schools, hospitals, public spaces, or large community impact.

Reports marked as too large for citizens are stored separately as institutional escalations and do not appear in the citizen quest map. The public escalation center shows evidence, status history, contractor track record, and itemized INR expenses. Authority write access is a prototype allowlist: set `MUNICIPAL_USER_IDS` to comma-separated authenticated user IDs. This is not connected to municipal systems. Keep the allowlist limited to trusted authority accounts.

The escalation center includes explicitly labeled demo projects and sample ledgers for presentations. These are demo-only records. Signed-in citizens may add one daily photo progress check per issue. The vision service compares today's photo with the preceding work photo for visual site continuity; citizens provide the observed completion percentage, and the displayed ETA is a projection from those reports, not an official contractor deadline. Contractor accounts are regular CivicQuest accounts linked by an authority; assigned contractors can then submit itemized claims with material/work photos and receipts.

The frontend authenticates with `/auth/register` and `/auth/login` and sends the returned bearer token. The API derives the user ID from that token. Do not pass XP, verification outcomes, or user IDs from frontend request bodies as trusted values.

## API contract

| Method | Path | Purpose |
| --- | --- | --- |
| POST | `/auth/register`, `/auth/login` | Create an account or sign in; returns a bearer token. |
| GET | `/users/me`, `/users/me/profile` | Get account or contribution, proof, badge, and XP-ledger history. |
| POST | `/quests` | Multipart: issue details, category, `visibility`, scope, photo, and location. AI/model approval is required for report XP. |
| GET | `/quests?status=active,completed` | Discover public citizen quests and the signed-in user's private quests. |
| GET | `/quests/:id` | Fetch one quest. |
| POST | `/quests/:id/proof` | Multipart: after photo and GPS. |
| POST | `/quests/:id/verify` | Run configured before/after and location verification. |
| POST | `/quests/:id/complete` | Complete an approved proof and distribute virtual XP once. |
| GET | `/leaderboard?period=global&type=users` | User or team ranking; period supports `global`, `weekly`, and `monthly`. Set `type=teams` for team rankings. |
| GET | `/missions/daily`, `/missions/history` | Read today's mission progress and past completions. |
| POST | `/missions/daily/:key/claim` | Claim an eligible daily XP reward once. |
| GET | `/impact` | Read database-backed civic impact metrics and area participation. |
| GET/POST | `/quests/:id/validation` | Read aggregate validation or submit nearby feedback (one per user/quest; max 10 per hour). |
| POST | `/squads`, `/squads/join` | Create/join a Duo, Trio, or Squad using an invite code. |
| POST | `/quests/:id/collaborators` | Invite a citizen to a specific public quest; accepted members can collaborate and share resolver XP. |
| GET | `/escalations`, `/escalations/:id` | View institutional issue status, contractor details, expenses, and daily progress. |
| GET | `/cost-benchmarks?latitude=…&longitude=…` | Read nearby unit-rate references and supported claim line items. |
| POST | `/escalations/:id/claims` | Assigned contractor or authority submits quantity × rate and evidence photos. |
| POST | `/authority/expense-claims/:id/review` | Authority approves/flags/rejects a claim or records a partial/final payment and reference. |

Further authority, contractor-rating, skills, and collaboration-message endpoints are implemented in `server/index.js`; authority mutations require an authenticated user ID listed in `MUNICIPAL_USER_IDS`.

Successful quest creation returns:

```json
{
  "quest": {
    "id": 1,
    "creator_id": 1,
    "title": "Garbage near my street",
    "description": "A bag of litter needs collecting.",
    "photo_url": "http://localhost:4000/uploads/…jpg",
    "latitude": 18.5204,
    "longitude": 73.8567,
    "creator_xp": 50,
    "solver_xp": 100,
    "status": "active"
  }
}
```

XP configuration: `QUEST_CREATOR_XP` (default 50), `QUEST_COMPLETION_XP` (default 100), and `QUEST_RESOLVER_SHARE_PCT` (default 80). The remaining completion share goes to the original reporter. All rewards are virtual XP; there are no money transfers or vouchers. Duplicate photo hashes, one-time ledger keys, proof ownership checks, location checks, and community-validation limits help prevent repeat or unauthorized rewards. Community validation supplements the AI result and cannot grant XP by itself.

Expense entries keep the submitted claim, authority-approved amount, and amount recorded as paid separately. Review actions are audited with notes and a payment reference; recording “paid” does not verify a bank transfer. Pune unit-rate seeds are explicitly illustrative. After at least three non-demo approved records for the same item within 25 km, nearby averages use those reviewed records. Material-image review reads visible labels and apparent condition only; it cannot authenticate brands or replace laboratory/specification checks. Labour requirements are preliminary crew-day calculations from authority-entered project scope. Travel checks use straight-line distance with a rough road factor and must be checked against route logs. Equipment suggestions are scope heuristics that require engineering review.

The API supports a local AI verification path where a configured model/provider exists. If a required model or provider is unavailable, the relevant report/proof remains unapproved and XP is withheld; the app does not fabricate a successful result. Review model availability at startup and configure the AI service and provider keys as described in `README.md` before demonstrating a complete verified reward flow.

## Demonstrating the contractor workflow

1. Register separate CivicQuest accounts for the issue reporter, authority and contractor. Set `MUNICIPAL_USER_IDS` to the authority account ID and restart the API.
2. As the authority, open **Large issue escalation** and add a contractor using the contractor account's registered email. Include public work records or references for citizens to review.
3. Select the issue, choose **contractor assigned**, and enter a demo allocation, the public selection reason and a status update. Citizens can view the assignment history, contractor profile and demo ledger.
4. As the contractor, open **Contractor workspace** from the dashboard or Public works and select the assigned issue. Save category-level planned spending, publish a progress note, and submit itemized claims. The authority reviews claims and records simulated payments.
5. Open the private project conversation as the reporter, assigned contractor or an authorized reviewer. Citizens can see public progress and financial summaries. Assignment conversations are scoped to the contractor so a replacement does not receive the previous contractor's messages.

All allocations and payment records in this demo are simulated. A new assignment requires a linked contractor account. A contractor controls the spending plan and progress for active assigned jobs. The authority controls the allocation, assignment, status and payment reviews.
