<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/assets/logo-dark.svg" />
    <img src="frontend/public/favicon.svg" width="56" height="56" alt="Roomies logo" />
  </picture>

  <h1>Roomies</h1>

  <p><b>A fair chore rota for shared houses.</b></p>

  <p>
    Roomies picks whose turn it is, your roommates approve each job from a photo,<br />
    and shared bills split equally.
  </p>

  <p>
    <a href="#getting-started"><b>Get started</b></a>
    &nbsp;·&nbsp;
    <a href="#how-a-turn-works"><b>How a turn works</b></a>
    &nbsp;·&nbsp;
    <a href="#architecture"><b>Architecture</b></a>
    &nbsp;·&nbsp;
    <a href="https://github.com/SpiritOfKedar/Roomies/issues"><b>Report a bug</b></a>
  </p>

  <p>
    <img src="https://img.shields.io/badge/license-ISC-0f1f17?style=flat-square" alt="License: ISC" />
    <img src="https://img.shields.io/badge/node-%E2%89%A520-0f1f17?style=flat-square" alt="Node.js 20 or later" />
    <img src="https://img.shields.io/badge/PRs-welcome-0f1f17?style=flat-square" alt="Pull requests welcome" />
  </p>
</div>

<br />

<p align="center">
  <img src=".github/assets/landing.webp" alt="The Roomies landing page: a fair chore rota for shared houses" width="100%" />
</p>

## About

Every shared house runs into the same three arguments: whose turn it is, whether the job was actually done, and who still owes money for the internet bill. Most houses try to settle them with a whiteboard or a group chat, and both stop working the week someone stops updating them.

Roomies swaps the whiteboard for rules the whole house agrees to. Chores rotate on their own and take everyone's current load into account. A turn only counts once the rest of the house has approved a photo of the finished job. Points, penalties and shared expenses live in the same place, so nobody has to keep score by hand.

## How a turn works

1. **Roomies picks the next roommate.** The person who just did the chore is skipped, and the turn goes to whoever has the lightest load and has gone longest without this chore. Anyone already holding two open chores is passed over while someone else can take it.
2. **They hand in a photo** of the finished job, with an optional note.
3. **The house votes on it.** Everyone except the assignee can vote, and a simple majority decides.
4. **Sent back? They hand it in again.** A rejected photo can be resubmitted up to three times, with at least 24 hours to respond after each rejection.
5. **Approved: points go on the board and the turn moves on.** A missed deadline or a final rejection adds a penalty instead.

A chore either follows a schedule (every Saturday, say), or the next turn starts as soon as the last one ends and lasts a fixed window. In a house of one, photos are approved automatically.

```mermaid
stateDiagram-v2
  direction LR
  [*] --> pending: assigned
  pending --> submitted: photo handed in
  submitted --> completed: majority approves
  submitted --> disputed: majority rejects
  disputed --> submitted: handed in again
  submitted --> rejected: rejected, no retries left
  pending --> expired: deadline passed
  disputed --> expired: deadline passed
  completed --> [*]: next roommate's turn
```

## Inside a house

<p align="center">
  <img src=".github/assets/dashboard.webp" alt="A house in Roomies, showing the Tasks, Chat, Expenses, Leaderboard, Swaps and Penalties tabs" width="100%" />
</p>

Each house has six tabs:

| Tab | What it does |
|-----|--------------|
| **Tasks** | Chores that need you, ones in progress, and finished ones. Create a chore, set its effort from 1 to 10 (10 points per step when approved, a fine of 5 per step if missed), and choose how often it repeats. |
| **Chat** | One conversation for the whole house. |
| **Expenses** | Log a bill and it splits equally across current members. The payer's share is settled automatically; everyone else settles their own. |
| **Leaderboard** | Points from approved turns, minus unpaid penalty points. |
| **Swaps** | Offer one of your chores to a roommate. The swap only happens if they accept. |
| **Penalties** | Points and fines from missed or rejected turns, and who has settled them. |

Every chore also has its own page with the current turn, what happens next, and every earlier turn with its photos, votes and comments.

Outside a single house, **My Tasks** and **Expenses** gather everything across all your houses, and **Community** shows how you rank in each one. Roommates join with an invite code, admins manage members and roles, and per-house alerts send a browser notification when something new is waiting on you. You can sign in with email or Google, and recover an account by email link or security questions.

## Tech stack

<p>
  <img src="frontend/public/assets/icons/nextjs.svg" height="30" alt="Next.js" title="Next.js" />&nbsp;&nbsp;&nbsp;
  <img src="frontend/public/assets/icons/react.svg" height="30" alt="React" title="React" />&nbsp;&nbsp;&nbsp;
  <img src="frontend/public/assets/icons/tailwindcss.svg" height="30" alt="Tailwind CSS" title="Tailwind CSS" />&nbsp;&nbsp;&nbsp;
  <img src="frontend/public/assets/icons/nodejs.svg" height="30" alt="Node.js" title="Node.js" />&nbsp;&nbsp;&nbsp;
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/assets/prisma-dark.svg" />
    <img src="frontend/public/assets/icons/prisma.svg" height="30" alt="Prisma" title="Prisma" />
  </picture>&nbsp;&nbsp;&nbsp;
  <img src="frontend/public/assets/icons/postgres.svg" height="30" alt="PostgreSQL" title="PostgreSQL" />&nbsp;&nbsp;&nbsp;
  <img src="frontend/public/assets/icons/redis.svg" height="30" alt="Redis" title="Redis" />
</p>

| Layer | |
|-------|---|
| Web | Next.js 15 (App Router), React 19, TanStack Query, Tailwind CSS |
| API | Express 5, TypeScript, Zod, Prisma |
| Data | PostgreSQL (tested on Neon), Redis (tested on Upstash) |
| Jobs | BullMQ: an hourly deadline sweeper and a rotation safety net |
| Uploads | Cloudinary in production, local disk in development |

## Architecture

```mermaid
flowchart LR
  web["Next.js app<br/>:4000"] -- "REST + JWT" --> api["Express API<br/>:4001"]
  api --> pg[("PostgreSQL")]
  api --> redis[("Redis")]
  jobs["BullMQ workers"] --> redis
  jobs --> pg
  api --> files["Cloudinary or<br/>local uploads"]
```

The API is a modular monolith. Each domain in [`backend/src/modules`](backend/src/modules) (`auth`, `house`, `tasks`, `voting`, `expenses`, `penalty`, `messages`, `leaderboard`, `users`) is split the same way:

```
*.routes.ts      routing, auth middleware, Zod validation
*.controller.ts  request and response mapping
*.service.ts     business rules and transactions
*.repository.ts  Prisma queries
```

A few decisions are worth knowing before you change anything:

- **Assignment, voting and swaps run inside Prisma transactions with row locks.** Two roommates acting at the same moment cannot double-assign a chore or have a vote counted twice.
- **A chore is separate from its turns.** A `Chore` is the recurring template (title, schedule, effort). Each `Task` is one turn assigned to one person, and each `TaskSubmission` is one photo attempt within that turn. Votes and comments attach to a submission.
- **Turn windows never derive from the previous turn's deadline**, so a dispute, swap or admin edit on one turn cannot stretch every turn after it.
- **The house dashboard is cached in Redis**, while vote statuses are always read fresh. The cache falls back to the database when Redis is down, but the background jobs need Redis to run.
- **The landing page at `/` is plain HTML** in [`frontend/public/landing`](frontend/public/landing), served through a Next.js rewrite. Everything else is the Next.js app.

## Getting started

You need **Node.js 20+**, **PostgreSQL** and **Redis**. Hosted Neon and Upstash free tiers work fine.

```bash
git clone https://github.com/SpiritOfKedar/Roomies.git
cd Roomies

# API
cd backend
npm install
cp .env.example .env          # set DATABASE_URL, DIRECT_URL, the JWT secrets and Redis
npx prisma migrate deploy
npm run dev                   # http://localhost:4001

# Web, in a second terminal
cd frontend
npm install
cp .env.example .env.local
npm run dev                   # http://localhost:4000
```

Open [localhost:4000](http://localhost:4000), start a house and share its invite code. The API health check is at [localhost:4001/health](http://localhost:4001/health).

<details>
<summary><b>Environment variables</b></summary>

<br />

`backend/.env`

| Variable | Required | Notes |
|----------|:--------:|-------|
| `DATABASE_URL` | Yes | Pooled Postgres connection string |
| `DIRECT_URL` | Yes | Direct (non-pooled) connection, used for migrations |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` | Yes | At least 16 characters each |
| `REDIS_URL` | Yes¹ | Or `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN` |
| `CORS_ORIGIN`, `FRONTEND_URL` | | Default `http://localhost:4000` |
| `PORT` | | Default `4001` |
| `TASK_MAX_OPEN_PER_USER` | | Open chores per person before rotation passes them over. Default `2` |
| `TASK_MAX_RESUBMISSIONS` | | Retries after a rejected photo. Default `3` |
| `ROTATION_DEFAULT_DEADLINE_DAYS` | | Turn length when a chore has no schedule or window. Default `7` |
| `CLOUDINARY_*` | | All three set enables Cloudinary; otherwise uploads go to `./uploads` |
| `SMTP_*` | | Password reset email. Unset, the reset link is logged to the console |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | | Enables Google sign-in |

¹ Without any of these the API connects to `REDIS_HOST:REDIS_PORT`, which defaults to `localhost:6379`.

`frontend/.env.local`

| Variable | Notes |
|----------|-------|
| `NEXT_PUBLIC_API_URL` | API base URL. Default `http://localhost:4001` |
| `NEXT_PUBLIC_GOOGLE_CLIENT_ID` | Same client ID as the API, to show the Google button |

See [`backend/.env.example`](backend/.env.example) for every option.

</details>

<details>
<summary><b>API reference</b></summary>

<br />

Protected routes expect `Authorization: Bearer <accessToken>`. Every response uses the same envelope:

```json
{ "success": true, "data": {}, "error": null }
```

| Prefix | Covers |
|--------|--------|
| `/api/auth` | Register, login, refresh, logout, Google OAuth, account recovery |
| `/api/users/me` | Profile, password, security questions, account deletion |
| `/api/houses` | Create, join, update, leave; invite codes; members and roles; `/:id/dashboard` |
| `/api/houses/:id/chores` | List chores, assign a new one |
| `/api/chores/:id/thread` | Every turn, photo, vote and comment for a chore |
| `/api/tasks/:id` | Turn detail, `submit`, `thread`, `history`, `feed`, `comments` |
| `/api/tasks/:id/vote` | Approve or reject the current photo |
| `/api/houses/:id/swaps` | Offer and resolve swaps |
| `/api/houses/:id/expenses` | Log expenses, summary, settle a split |
| `/api/expenses` | Your expenses across every house |
| `/api/houses/:houseId/penalties` | List and settle penalties |
| `/api/houses/:id/leaderboard` | House rankings |
| `/api/houses/:id/messages` | House chat |

</details>

## Project structure

```
Roomies/
├── frontend/                   Next.js app, port 4000
│   ├── public/landing/         static landing page served at /
│   └── src/
│       ├── app/(auth)/         login, register, password recovery
│       ├── app/(app)/          dashboard, houses/[id], chores/[choreId], tasks, expenses, community, profile
│       ├── components/         shared UI
│       ├── hooks/              useAuth, useHouseDashboard, useHouseAlerts
│       └── lib/                API client, endpoints, query keys
│
└── backend/                    Express API, port 4001
    ├── prisma/                 schema.prisma and SQL migrations
    ├── scripts/                one-off maintenance scripts
    └── src/
        ├── app.ts              server entry and route mounting
        ├── modules/            one folder per domain
        └── shared/             db, cache, jobs, middleware, utils
```

## Development

```bash
# backend/
npm run dev              # prisma generate, then tsx watch
npm test                 # Jest + Supertest
npm run test:coverage
npm run lint
npm run db:migrate       # create a migration from schema changes
npm run db:studio        # browse the database

# frontend/
npm run dev
npm run build
npm run lint
```

Tests run with `NODE_ENV=test` against the database configured in `backend/.env.test`.

<details>
<summary><b>Upgrading a database from before chores existed</b></summary>

<br />

Migration `20260616120000_add_chores` adds the `chores` table. After deploying it, run the backfill once:

```bash
cd backend
npx tsx scripts/backfill-chores.ts
```

It follows each rotation chain, merges duplicate titles within a house, creates one `Chore` per group, and sets `chore_id` and `cycle_number` on every task.

</details>

## Deploying

- Use strong `JWT_*` secrets and set `CORS_ORIGIN` to your frontend's domain.
- Point `DATABASE_URL` at a pooled connection and `DIRECT_URL` at a direct one.
- Configure Cloudinary. Local uploads do not survive a redeploy on most hosts.
- Make sure Redis is reachable. The workers run inside the API process.
- `npm run start:prod` in `backend/` builds, applies migrations and starts the server.

## Contributing

Issues and pull requests are welcome. For anything bigger than a bug fix, please open an issue first so we can agree on the approach. Before sending a pull request, run `npm run lint` and `npm test` in `backend/`, and `npm run lint` in `frontend/`.

## License and credits

Roomies is released under the ISC license, as declared in [`backend/package.json`](backend/package.json).

- UI components adapted from [Rare UI](https://rareui.com), [oxyn](https://oxyn.space) and [React Bits](https://reactbits.dev). Their licenses are reproduced in [`frontend/THIRD_PARTY_NOTICES.md`](frontend/THIRD_PARTY_NOTICES.md).
- Technology logos from [gilbarbara/logos](https://github.com/gilbarbara/logos) (CC0). The marks belong to their owners.
- The dish-rack photo in the landing screenshot is [“Dish rack”](https://commons.wikimedia.org/wiki/File:Dish_rack.JPG) by Mcapdevila, [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0). Credits for the other landing photographs are in [`frontend/public/landing/img/credits.json`](frontend/public/landing/img/credits.json).
