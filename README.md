# Kudumbam — shared family tree (Angular + D3.js + PostgreSQL)

A family tree that family members sign in to and edit together. Any family can use it: a tree starts empty,
or from a GEDCOM (.ged) file exported from another family tree app. The app name is a setting
(`appName` in `src/environments/`).

One site serves many families: anyone can sign in and start a tree, and each tree is visible only to the relatives
invited to it (see `docs/multi-tree-plan.md`).

- **Browser app** (`src/`): Angular 20 + D3.js. Reads and writes the tree through the API.
- **API server** (`server/`, its own repository: https://github.com/pbrajesh/kudumbam-app): Express 5 + PostgreSQL. Runs Google sign-in and checks who is allowed to do what.
- **Supabase**: an optional daily off-site copy of the database. It is not used for sign-in.

Requires Node 22.18+.

## Architecture

```mermaid
flowchart LR
    Browser["Relative's browser<br/>Angular 20 + D3.js app"]
    Google["Google sign-in"]
    CF["Cloudflare Tunnel<br/>(or port forwarding)"]

    subgraph Pi["Raspberry Pi"]
        direction TB
        Apache["Apache :80"]
        Static["/opt/family-tree/app<br/>built Angular app"]
        API["API server :3000<br/>Node + Express 5<br/>systemd: family-tree-api"]
        PG[("PostgreSQL<br/>database familytree")]
        Dumps[("/var/backups/family-tree<br/>pg_dump, 14 days kept")]
    end

    subgraph Supabase["Supabase"]
        Copy[("Supabase Postgres<br/>schema familytree_backup")]
    end

    Browser -- "HTTPS" --> CF --> Apache
    Apache -- "everything else" --> Static
    Apache -- "/api/*" --> API
    API -- "SQL" --> PG
    Browser -. "choose account" .-> Google
    API -. "code → ID token<br/>(checked against Google's keys)" .-> Google
    PG -- "nightly 03:30<br/>family-tree-backup.timer" --> Dumps
    PG -- "daily 16:00 IST<br/>family-tree-supabase.timer" --> Copy
```

- **Browser app** (this repository): served as static files by Apache on the Pi. “Continue with Google” goes to
  `/api/auth/google`; after Google the API sets an HttpOnly session cookie that every `/api` call carries.
- **Apache** serves `/opt/family-tree/app` and passes `/api/*` to the API on `127.0.0.1:3000`, so the app and the API
  share one address and need no CORS set-up. Relatives reach it through a Cloudflare Tunnel or port forwarding.
- **API server** ([kudumbam-app](https://github.com/pbrajesh/kudumbam-app)): runs the Google sign-in (OpenID Connect
  with PKCE), keeps sessions, and reads and writes the local PostgreSQL. All family data stays on the Pi.
- **Backups:** `backup-db.sh` dumps the database every night at 03:30 into `/var/backups/family-tree` (14 days kept),
  and `supabase-sync.sh` copies it daily at 16:00 IST into the private `familytree_backup` schema of the Supabase
  Postgres. Both run from systemd timers; see [deploy/raspberry-pi/README.md](deploy/raspberry-pi/README.md#backups).

## Get the code

The web app (this repository) and the API server ([kudumbam-app](https://github.com/pbrajesh/kudumbam-app)) are
separate repositories. Clone the server **into a `server/` folder inside this one** — the dev proxy, the guides and
the Raspberry Pi packaging expect that layout:

```bash
git clone https://github.com/pbrajesh/kudumbam-web.git
cd kudumbam-web
git clone https://github.com/pbrajesh/kudumbam-app.git server
```

`server/` is ignored by this repository; commit server changes from inside `server/`.

## Set up

### 1. Google sign-in
1. In [Google Cloud Console](https://console.cloud.google.com/), create a project. **APIs & Services → OAuth consent
   screen**: External, app name, support email, scopes `openid`, `email`, `profile`; publish it when you go live.
2. **Credentials → Create credentials → OAuth client ID**, type **Web application**, with authorized redirect URI
   `http://localhost:4200/api/auth/google/callback` (add `https://<your domain>/api/auth/google/callback` later).
3. Put the client ID and secret in `server/.env` (next step). Nothing about sign-in goes in `src/environments/`:
   the browser never sees a Google token or the secret.

### 2. Database and API server
```bash
cd server
npm install
cp .env.example .env          # then set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env
npm run db:dev                # terminal 1: local PostgreSQL (PGlite, nothing to install), port 54329
npm run member -- create-tree "The Example family" you@example.com   # terminal 2: your tree, you as owner
npm start                     # terminal 2: API on http://localhost:3000
```
To use a real PostgreSQL server (version 15 or later) instead, set `DATABASE_URL` in `server/.env` and remove
`PG_POOL_MAX`. Tables are created and updated automatically on start from the numbered files in
`server/migrations/` (never edit one that has run; add a new file). `npm run backup` saves every table to a JSON
file in `data/`.

### 3. Browser app
```bash
npm install
npm start          # http://localhost:4200 (forwards /api to the API server)
npm run build      # production build in dist/
```

Sign in, then either click **Add the first person**, or **Import a .ged file**. Your own family files can live
in `data/`, which is neither served by the app nor committed to git.

## Who can do what

Anyone who signs in can start a family tree (up to `MAX_TREES_PER_USER`, default 5) and becomes its owner.
Each person can belong to several trees with a different role in each. The front page, **My trees**, lists
them; each tree has its own link (`/t/<id>`) that can be bookmarked or shared, and the picker in a tree's header
switches between them. A tree is visible only to its members. Owners can rename or delete a tree in **Settings**
(deleting asks you to type the tree's name).

| Role | Can |
|---|---|
| Not in any tree | Sign in, then sees "not on the family list yet" |
| `viewer` | See the tree and export it |
| `editor` | Edit, add, delete, undo/redo, settings, import (replaces the whole tree) |
| `owner` | Everything an editor can, plus manage members, rename and delete the tree. Every tree keeps at least one owner. |

**Inviting relatives:** an owner opens **Members**, adds the person's email and a role, and sends them the
ready-made message it shows (WhatsApp, email…). They get access the first time they sign in with that address.
Owners can change roles or remove people there; anyone can leave a tree (except its only owner).

**Finding yourself in the tree:** a member opens their own card and chooses **This is me**. An owner sees the claim
in **Members** (with a count on the button) and approves or turns it down; owners can also link any member to a
person there, and are linked straight away when they choose This is me themselves. Once linked, the tree opens on
you, your card is marked **You**, and **Find me** jumps back to it. Each person can be linked to one member per tree.
The command-line script below does the same from the server:

```bash
cd server
npm run member -- trees
npm run member -- create-tree "The Example family" owner@example.com
npm run member -- add cousin@example.com viewer      # add --tree "<name or id>" when there is more than one tree
npm run member -- add aunt@example.com editor
npm run member -- remove cousin@example.com
npm run member -- list
```

## Using it

A **Help** page (`/help`, open without signing in) explains all of this for family members and for tree owners;
the header of every page links to it. A two-minute screen recording of the app with a made-up family is attached
to the [Walkthrough video release](https://github.com/pbrajesh/kudumbam-web/releases/tag/v1)
([download the MP4](https://github.com/pbrajesh/kudumbam-web/releases/download/v1/kudumbam-walkthrough.mp4)).

- **Tree**: hourglass view. Ancestors of the centred person above, descendants with their spouses below.
  Click a card to open it; double-click (or Enter) to centre the tree on that person. Drag to pan, scroll to zoom.
  A `+` on a card means there are more relatives off-screen. Dashed cards are deceased; dashed couple lines are former partnerships.
- **People list**: search anyone and jump to them.
- **Edit** (editors): names, sex, birth/death dates and places, notes. Add father, mother, spouse, son, daughter, brother or sister;
  link an existing person as a spouse; unlink or delete. Every change is saved for everyone straight away
  ("saving…" shows in the header). Undo/redo also save.
- **Two people editing**: if someone else changed the same people first, your change is not saved, the latest tree is
  shown, and you are asked to make the change again. Use **Reload latest** to see others' edits.
- **Settings** (editors): how a new child's surname is filled in — father's surname (default), father's given name
  (common in South India), or blank. **Make home person** in a person's panel sets who the tree opens on.
- **Import / Export**: import any GEDCOM 5.5.x file (replaces the shared tree; undo puts the previous one back);
  export writes GEDCOM 5.5.1 (UTF-8). Tags the editor does not handle are kept and written back unchanged.

## Tests
```bash
cd server
npm test           # 45 API tests against a real (in-memory) PostgreSQL, using a made-up family
npm run typecheck
```

## Going live
**On a Raspberry Pi (the chosen set-up):** follow [deploy/raspberry-pi/README.md](deploy/raspberry-pi/README.md) —
PostgreSQL, the API and the app all on the Pi behind Apache, reached through a Cloudflare Tunnel or port forwarding.
On your PC, after `npm run build`, `deploy/raspberry-pi/package.sh` zips the app, and the API's own
`deploy/package.sh` (in kudumbam-app) zips the API; on the Pi, `install-server.sh` installs or updates the API and `install-web.sh` the app.

**On hosted services instead:** three pieces — the Angular app (static files), the API server with a PostgreSQL
database, and a Google OAuth client. Sign-in uses a cookie for `/api` on the app's own address, so the app host must
pass `/api/*` through to the API (a proxy rewrite) rather than the app calling another domain.

1. **Database:** a managed PostgreSQL **15 or newer** with daily backups (Neon, Render, Railway, Supabase Postgres…).
   Copy its connection string. Tables are created by the API on its first start.
2. **API server** (Render, Railway, Fly.io, or any machine with Node 22.18+): root folder `server`, build command
   `npm ci`, start command `npm start`. Environment variables:
   - `DATABASE_URL` — from step 1 (no `PG_POOL_MAX`)
   - `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` — from step 1 of Set up
   - `PUBLIC_URL` — the app's address, e.g. `https://family.example.com`
   - `TRUST_PROXY=1` — these hosts put a proxy in front of the API
   - optional: `MAX_TREES_PER_USER`, `MAX_MEMBERS_PER_TREE`, `MAX_PEOPLE_PER_TREE`

   Check `https://<api address>/api/health` answers `{"ok":true}`.
3. **App:** leave `apiUrl` empty, set `privacyContact` if you like in
   `src/environments/environment.production.ts`, run `npm run build`, and publish `dist/family-tree/browser`
   (Netlify, Vercel, Cloudflare Pages…). The host must send `index.html` for paths it has no file for, so links like
   `/t/<id>` open directly: Netlify reads the included `_redirects`; on Vercel add a rewrite of `/(.*)` to `/index.html`. Add a proxy rewrite
   first, e.g. on Netlify `/api/*  https://<api address>/api/:splat  200` above the existing line.
4. **Google:** add `https://<app address>/api/auth/google/callback` to the OAuth client's redirect URIs.
5. **Before inviting others:** read `/privacy` and adjust it to your situation, and move your own tree across
   (export a .ged here, import it there, or point `DATABASE_URL` at a copy of your database).

## Source map

| File | What it does |
|---|---|
| `src/app/gedcom.ts` | GEDCOM parser and serializer (lossless round-trip of the sample file) |
| `src/app/models.ts` | `Person`, `Family`, `TreeData` types and name/date helpers (the server has a copy of the types) |
| `src/app/family-store.service.ts` | Signal store: selection, focus, edits, undo/redo, saving to the API |
| `src/app/tree-api.service.ts` | Calls to the API server |
| `src/app/auth.service.ts`, `auth.interceptor.ts` | Who is signed in (`/api/auth/session`), Google sign-in redirect, sign-out; API calls carry the session cookie and a 401 shows the sign-in screen |
| `src/app/login.component.ts` | Sign-in screen |
| `src/app/tree-layout.ts` | Hourglass layout with `d3.hierarchy` + `d3.tree` (couples drawn side by side) |
| `src/app/tree-view.component.ts` | D3 rendering, zoom/pan, transitions, keyboard access |
| `src/app/person-editor.component.ts` | Edit panel and relationship actions (read-only for viewers) |
| `src/app/app.component.ts` | Shell: sign-in gates, toolbar, people list, import, export dialog |
| `server/src/app.ts` | API routes |
| `server/src/auth.ts` | Token check and member lookup |
| `server/src/tree-repo.ts` | Reading and writing one tree in PostgreSQL (every query is limited to that tree), with version checks |
| `server/migrations/*.sql` | Database structure, applied in order: `trees`, `tree_members`, and `people`, `families`, `family_children` (each row belongs to a tree) |
| `server/test/fixtures/sample.ged` | A made-up family used by the tests |

