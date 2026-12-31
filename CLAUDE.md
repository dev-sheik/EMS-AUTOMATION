# EMS UI automation: handoff guide for AI sessions

Read this whole file before writing or running anything. It holds the rules the project owner gave, the conventions every finished module follows, and the traps already hit. If something "isn't working as expected", check **Troubleshooting** first.

## 1. What this project is

- A **Playwright + TypeScript UI-automation suite** for the **EMS (Examination Management System)**, built by the owner's team.
- This repo: `dev-sheik/EMS-AUTOMATION` (the automation suite).
- The app under test is the dev team's repo `https://github.com/srinivasansuit/ems.git` (React 19 + NestJS + Prisma + Postgres monorepo). Clone it **read-only elsewhere** to learn the business logic (screens are in `apps/client/src/features/<module>`, rules in `packages/shared/src/*.ts`, server rules in `apps/server/src/<module>`). Never edit it.
- Scope: **UI automation first** (API/other layers later, only when asked).
- **Goal (owner, 2026-12-17): take batch 2022 through its whole life in the app, like a real college.** Create the batch, its students and its full 8-semester curriculum, then conduct every semester for real: exam cycle → nominal roll → applications → question papers → timetable → seating → attendance → marks → moderation → results → publication, semester 1 to 8, with planned failures so arrears and supplementary exams carry through, ending in the consolidated grade sheet and classification. `tests/full-flow` runs that whole life end to end; each module spec also runs on its own.
- **All four years at once (owner, 2026-12-24).** A real college has every year in class together, so a new batch joins batch 2022 each year (2023, 2024, 2025) and all of them write the same exams, each in its own semester. The run stops when batch 2022 graduates (APR/MAY 2026 and its supplementary exam):

  | Exam | Cycle | 2022 | 2023 | 2024 | 2025 | Happens before it |
  | --- | --- | --- | --- | --- | --- | --- |
  | 1 | NOV/DEC 2022 | S1 | | | | |
  | 2 | APR/MAY 2023 | S2 | | | | |
  | 3 | NOV/DEC 2023 | S3 | S1 | | | batch 2023 admitted; Vasanth Kumar joins 2022 by lateral entry |
  | 4 | APR/MAY 2024 | S4 | S2 | | | |
  | 5 | NOV/DEC 2024 | S5 | S3 | S1 | | batch 2024 admitted; Manoj Prabhu (2023) leaves for a year |
  | 6 | APR/MAY 2025 | S6 | S4 | S2 | | |
  | 7 | NOV/DEC 2025 | S7 | S5 | S3 | S1 | batch 2025 admitted; Manoj rejoins with 2024; Meena's moves |
  | 8 | APR/MAY 2026 | S8 | S6 | S4 | S2 | |
- The README.md is stale (it describes the original SauceDemo sample). This file is the source of truth.

## 2. Standing rules from the owner (do not break)

1. **Batches 2022 to 2025, 100 students per department each (owner, 2026-12-26; 10 students a batch before, and only batch 2022 before 2026-12-24).** `config/index.ts`: `BATCH_YEAR` (2022) is the first batch, the one the module specs work on; `BATCH_YEARS` is every batch of the run, from `EMS_BATCHES` in `.env` (empty = all four). Never hard-code a batch year. **`EMS_BATCHES` must match the database:** one conducted with batch 2022 alone needs `EMS_BATCHES=2022`, because the exam dates change when batches share an exam. A batch can still be added until its first exam's results are published; after that the ensure helpers refuse it with this hint (`expectNotTooLate`). Each batch admits 100 CSE and 100 ECE students in sections A and B of 50 (`CLASS_SIZE` in `config/index.ts`, from `EMS_CLASS_SIZE` in `.env`: empty = 100, `0` = only the named students, 6 CSE and 4 ECE, 20 to 100 = a trial size). **`EMS_CLASS_SIZE` must match the database too:** one conducted with the small classes needs `EMS_CLASS_SIZE=0`.
2. **Idempotent "ensure" pattern.** Every step first checks whether its data exists:
   - exists → **only verify the values**, move on (`'verified'`);
   - missing → create it through the UI, reload, re-verify (`'created'`).
   - Never blindly re-create. **No truncate/reset-style setup inside the suite.** (Resetting a local scratch DB by hand for a from-scratch check is fine, but the suite itself must not do it.)
3. **Each module runs on its own AND the whole flow runs end to end** (`tests/full-flow`). A module that needs prerequisites (e.g. Staff needs Subjects, which need Programmes) creates/verifies them itself through `utils/ensure/*`.
4. **One browser, one worker, one login session** for all scenarios, run **slowly like a manual user** ("never rush"). Not a new browser or login per test. One exception (owner, 2026-12-30): what a user with **Read access** sees is checked in a second window, signed in as `viewer.2022` (`asReadOnlyUser` in `utils/readOnlyUser.ts`). The administrator switches that account on with a new random password, never kept, and off again at the end. The same account shows what a denied module, an ended override and a missing unlock right look like (2026-12-31, `overrides` of the same helper).
5. **Folder structure follows the app menu**: `tests/setup`, `tests/exam-preparation`, `tests/results`, `tests/reports`, plus `tests/full-flow`. One numbered spec per module in menu order. Internal Staff has no folder (Faculty Workspace is not built).
6. **Test data lives in separate data files** (one per module, "MNC standard"), never inline in specs or page objects: `test-data/setup/<module>.data.ts`, re-exported from `test-data/index.ts`.
7. **Do not commit or push unless the owner asks.** Do not stop processes you did not start (the owner's own Docker container `ems-db-1` on port 5435 must be left alone).
8. Treat the owner's personal details (name, email) as private; do not put them in files, commits to shared remotes, or external requests.
9. **Business logic first, not dev code: the business-logic app is the source of truth.** The rules of how a real college runs its exams and results live in the **EMS business-logic app** (repo `Kavin-uit/ems-business-logic`, folder `ems business logic` next to this one, or `EMS_BUSINESS_LOGIC_DIR` in `.env`): one plain-text file per menu module, `logic/<menu>/<module>.md`, plus `logic/shared/*.md`. The app's code is what is under test: it often has logic bugs and misses real-time scenarios, so never make a failing test pass just by copying what the dev code does. See **Writing automation from the business logic** below.
10. **Run tests in a visible (headed) browser** so the owner can watch what is being tested (`HEADLESS=false`, `--headed`); `SLOW_MO=0` is fine when speed is asked for.
11. **Follow the latest dev code (owner, 2026-12-29).** Whenever it changes: `git fetch` in the read-only app clone, read the diff of `main` **and** `origin/perinbaraj-dev` (new work lands there first) against the version named in section 6, update the automation it affects, and write tests for every new feature, in the existing folder structure. Rule 9 still decides what the right outcome is.

### Writing automation from the business logic (every time)

1. **Before writing or changing automation for a module, read its business logic:** `npm run logic -- <spec path | module key | code>` (e.g. `npm run logic -- tests/setup/07-staff.spec.ts`, `-- SU-07`). It prints the module's rules and the shared rules it refers to. `npm run logic:check` lists every spec with its logic file and how many rules are CONFIRMED / DRAFT / open questions; it fails if an automated module has no logic file.
2. **CONFIRMED rules** (`[CONFIRMED yyyy-mm-dd]`) are the expected behaviour: assert them, cite the rule code in the test title or an annotation (`testInfo.annotations.push({ type: 'rule', description: 'EP-01-R4' })`). If the app disagrees, the test fails and it is an app finding (section 9); do not bend the test.
3. **DRAFT rules and open questions:** before relying on one for an expectation that matters, **ask the owner**. Record the answer in the business-logic app (move it to the module's Rules as `[CONFIRMED <date>]`, remove the question), then write the automation from it. Never record answers only in this file. The client answers the open questions as multiple choice in that app (page "Questions for the college"; owner, 2026-12-30): **at the start of a session run `npm run questions` there** and turn new answers into CONFIRMED rules first, as its CLAUDE.md says, then update the tests. A new question goes there too (logic file and `questions/questions.js`).
4. **New behaviour found in the app** (a screen changed, a new rule appears): check it against the business logic first. If the logic does not cover it, add it to the module's **Open questions for the owner** and ask; if the app breaks a rule, add it to **Known app gaps** and report it.
5. The dev code is still read, but only for **how** to drive a screen (labels, ids, messages), never for **what** the right outcome is.
6. A new automated module needs its logic file first; add the spec to `SPEC_TO_LOGIC` in `scripts/business-logic.mjs`.

## 3. Repository layout

```
config/            env.{dev,qa,staging}.ts, index.ts (loads .env, exports BATCH_YEAR, credentials)
fixtures/
  auth.fixture.ts  worker-scoped shared page + login (import `test`/`expect` from HERE in specs)
  base.fixture.ts  registers every page object as a fixture (staffPage, subjectsPage, ...)
pages/
  BasePage.ts      abstract; `page` is public; `goto()`; header component
  setup/ ...       one Page Object per module: <Module>Page.ts (+ shared bases: BatchSchemePage.ts for per-batch schemes, SettingsScreenPage.ts for Institution/Exam Settings)
  exam-preparation/, results/, reports/   stubs, to be built
tests/<menu>/NN-<module>.spec.ts            numbered like the menu; stubs use test.fixme('to be automated')
test-data/
  index.ts         barrel: import data as `from '../../test-data'`
  setup/*.data.ts  one data file per module
  generated/       gitignored; Excel files the tests write at run time
utils/
  ensure/ensure<Module>.ts   prerequisites chain (ensureStaff -> ensureSubjects -> ensureProgrammes ...)
  ensure/ensureClasses.ts    the classes year by year: a new batch, lateral entry, break, rejoin
  excel.ts                   writeSubjectImport / writeStudentImport / writeStaffImport / readAllCellText
global/            global-setup.ts (logs target, requires ADMIN_PASSWORD)
playwright.config.ts
```

## 4. Running things

Prerequisites: Node >= 18 here (the dev app needs Node >= 24), `npm install`, `npx playwright install` once, a `.env` (copy `.env.example`; `.env` is gitignored):

```
TEST_ENV=qa
EMS_BASE_URL=http://localhost:5173
EMS_API_URL=http://localhost:4000/api
ADMIN_LOGIN=admin
ADMIN_PASSWORD=<the admin password of the target environment>
EMS_BATCHES=<empty for all four batches; 2022 for a database conducted with batch 2022 alone>
EMS_CLASS_SIZE=<empty for 100 students per department; 0 for a database conducted with the small classes>
EMS_THROWAWAY_DB=<empty; true only on a copy of the database that may be thrown away>
```

`EMS_THROWAWAY_DB=true` switches on the tests that leave permanent records (printing a grade sheet, which enters the issue register) or take published results back for a while (correcting marks: `utils/flow/reopenedResults.ts`). Everywhere else they skip themselves with that reason. Never set it for a database somebody keeps.

| Goal | Command |
| --- | --- |
| One module | `npx playwright test tests/setup/07-staff.spec.ts --project=setup` |
| One test by title | add `-g "part of the title"` |
| A whole menu folder | `npm run test:setup` (also `test:exam-preparation`, `test:results`, `test:reports`) |
| Full end-to-end flow | `npm run test:full` |
| Full flow on a freshly started local app (starts Docker, DB, and dev servers) | `npm run test:local` (also aliased as `test:local:fresh`) |
| Full flow against the local app (already running), URL only | `npm run test:local:url` (http://localhost:5173, password `ADMIN_PASSWORD`) |
| Full flow against the shared dev server, URL only | `npm run test:dev` (https://emsdev.coesystems.in, password `ADMIN_PASSWORD_DEV`; creates the batch-2022 data there) |
| Quality gates | `npm run typecheck` and `npm run lint` (must be clean; only the 2 known `no-conditional-in-test` warnings in `11-institution-settings.spec.ts` are tolerated) |

Config facts (`playwright.config.ts`): one project per menu folder (`setup`, `exam-preparation`, `results`, `reports`, `full-flow`) plus `smoke`, `ui-chromium/firefox/webkit`; `workers: 1`, `fullyParallel: false`, test timeout 240 s (20 min with full classes); headed unless `CI` or `HEADLESS=true`; `slowMo` = `SLOW_MO` env var, default **700 ms** (keep it slow).

**Verify-path check.** After a module passes the first time, run it **a second time**: every ensure annotation must now say `verified`. To print the annotations (global setup writes a log line to stdout, so the JSON reporter needs a file):

```
PLAYWRIGHT_JSON_OUTPUT_NAME=<some path>.json npx playwright test <spec> --project=setup --reporter=json,line
```

then read `suites[].specs[].tests[].annotations` from that file.

### Running the app under test locally

1. Clone the dev repo somewhere outside this repo. Use its README for exact steps; what worked here: copy its `.env.example` to `.env`, set `POSTGRES_PORT` to a **free** port (5436 was used because the owner's own container holds 5435), start the DB with `npm run db:up`, `npm install`, **build the shared package first** (`npm run build -w @ems/shared`, otherwise the seed fails), run migrations (`npm run db:deploy`), seed the admin with `SEED_ADMIN_PASSWORD=<throwaway> npm run db:seed`, then `npm run dev`.
2. Client is http://localhost:5173, API http://localhost:4000/api. Put the same admin password into this repo's `.env`.
3. Docker Desktop must be running first. After a reboot the containers come back by themselves; the dev servers do not.

### Setting up another tester's PC

Each tester runs the same automation code against their **own** local EMS app and database. The admin password differs per database, so it lives only in each tester's own `.env` (gitignored), never in the repo.

1. **Install once:** Node.js 24 or newer (the dev app asks for 24+), Docker Desktop (start it first), Git.
2. **The EMS app (first time only):**
   ```powershell
   git clone https://github.com/srinivasansuit/ems.git ems-app
   cd ems-app
   Copy-Item .env.example .env
   ```
   If port 5435 is taken on that PC, change `POSTGRES_PORT` in `ems-app\.env` to a free port (e.g. 5436) and the same port inside `DATABASE_URL`. Then:
   ```powershell
   npm install
   npm run db:up
   npm run build -w @ems/shared
   npm run db:generate
   npm run db:deploy
   $env:SEED_ADMIN_PASSWORD = '<admin password for THIS PC>'
   npm run db:seed
   ```
3. **The automation:** `git pull`, `npm install`, `npx playwright install`, `Copy-Item .env.example .env`, then set in `.env`:
   ```
   EMS_APP_DIR=<folder of that PC's ems-app>
   ADMIN_PASSWORD=<the password used for db:seed>
   ```
   Leave `EMS_BASE_URL` / `EMS_API_URL` as they are.
4. **Run:** `npm run test:local` (`scripts/run-local.ps1`). (`npm run test:local:url` only runs the tests against an app that is already running.) It stops any Node process on the EMS ports (5173/4000; never Docker containers), ensures Docker Desktop and the app's DB container are running, starts that PC's app fresh (shared build, migrations, `npm run dev`), runs the full flow headed, then stops the app. Options: `-- -Tests tests/setup -Project setup`, `-KeepApp`, `-SkipPrepare`, `-Headless`.

If it fails:
- **Login refused:** `ADMIN_PASSWORD` in `.env` does not match that database's seed password. Fix it; do not keep retrying (5 failures lock the account).
- **"Port held by ...":** something other than Node holds 5173 or 4000. Close it.
- **App does not start:** read `test-results\ems-app-dev.log` (usually Docker not running or Node older than 24).
- **"running scripts is disabled":** run `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned` once.

## 5. How a module is written (follow this order, every time)

1. **Read the business logic** of the module (`npm run logic -- <module>`, see section 2, rule 9) and ask the owner about anything DRAFT or unclear that the tests will depend on. **Then read the dev source** of the screen only to learn how to drive it: the feature `.tsx` files, the zod schema in `packages/shared/src`, the server service for refusal messages. Write down exact labels, ids, button names and error texts. Assert on the app's real wording.
2. **Data file** `test-data/setup/<module>.data.ts` (typed interfaces + constants + small helpers); add `export * from './setup/<module>.data';` to `test-data/index.ts`. Keys that are labels on screen are fine as record keys. Include a `TEMPORARY_*` item for the add/edit/delete test.
3. **Page Object** `pages/<menu>/<Module>Page.ts` extends `BasePage` (or a shared base like `BatchSchemePage`). It holds locators and actions: `open()`, `select()`, `fillForm()`, `expectForm()`, `save()`, `deleteSelected()`, `removeIfPresent()`, `ensure<Thing>()` returning `EnsureResult` (`'created' | 'verified'`, type exported from `pages/setup/ProgrammesBranchesPage.ts`), `ensureAll()`. No assertions about business scenarios here beyond verifying data.
4. **Ensure helper** `utils/ensure/ensure<Module>.ts` that first ensures prerequisites, then the module's own data. Other modules call it in `beforeAll`.
5. **Register the page object** in `fixtures/base.fixture.ts` (type + factory).
6. **Spec** `tests/<menu>/NN-<module>.spec.ts`:
   - `import { test, expect } from '../../fixtures/auth.fixture';`
   - `test.describe.configure({ mode: 'serial' });`
   - `beforeAll` ensures prerequisites with `sharedPage`.
   - First tests: ensure each data item, push `testInfo.annotations.push({ type: 'ensure', description: '<item>: created|verified' })`.
   - Then: list display, filters/search, **validation refusals** (assert the app's exact messages AND that nothing was saved, by reloading), Save/Cancel enablement, "Discard your unsaved changes?" prompt (dismiss then accept), duplicate refusals, add -> edit -> delete of a temporary record (decline the delete confirm first, then accept) with a `try/finally` cleanup that deletes strays, import/export where the screen has them.
   - Never leave test data behind (except the deliberate batch-2022 data set).
7. Run `npm run typecheck` and `npm run lint`, run the spec (create path), run it **again** (verify path), then report. Update the status table below.

Coding style: comments explain *why* in plain words; descriptive test titles written like sentences ("a member who handles subjects cannot be deleted"); prefer `getByRole`/`getByLabel`/stable ids (`#st-name`, `#f-year`, `#scheme-from`); no `waitForTimeout`; no CSS-chain locators unless nothing semantic exists.

## 6. EMS app facts worth knowing

- Layout is a master/detail screen: list on the left, form on the right. Status pill is `role=status` with `SAVED` / `EDITING`. Save errors appear in `role=alert` starting "That could not be done." (Settings screens: "These settings could not be saved.").
- Dialogs are `<dialog>` elements; locate with `dialog[open]`. Deletes and discards use `window.confirm`: handle with `page.once('dialog', d => d.accept())` (or `.dismiss()` to test "No").
- Excel import dialogs (`ImportDialog`): choose file with label "Excel file"; the dialog first *checks* ("All N rows are correct and ready to import."), then button "Import N <noun>", then "Imported N <noun>.".
- Login: refresh tokens are single-use, so **do not share storageState**; use the one shared logged-in page. 5 failed logins lock the account, so **never write wrong-password tests**.
- Batch-2022 data set (see `test-data/setup`): level UG; category ENG; branches `104` CSE and `106` ECE (**branch codes must be 3 digits**: register number = institution code `7312` + `22` + branch code + serial); the **full 8-semester curriculum** (CSE 49 subjects, ECE 47: theory, laboratories with 1.5 credits, electives as Optional from semester 5, mini project in 6, project work in 8; codes `<CS|EC><semester><serial>`, e.g. CS7001); the named students (6 CSE and 4 ECE, each with a planned story) and their classmates up to 100 a department; institution code `7312`; 6 staff; grade schemes effective 2022.
- **Semester of a student in an exam cycle** = (cycle year − batch) × 2, + 1 for an Odd cycle, + 2 for an Even one. The cycle year is the academic year: batch 2022 sits semester 1 in the 2022 Odd cycle (NOV/DEC 2022) … semester 8 in the 2025 Even cycle (APR/MAY 2026). A 2026 cycle is semester 9, past the 8 UG semesters, and its nominal roll is empty. `cycleOfSemester(n)` in `test-data/setup/exam-settings.data.ts` gives each semester's cycle; the data set holds all 8. Which cycle is current moves on with the batch (the flow makes each one current), so specs must not pin it.
- **Several batches: one key, the exam number** (`test-data/setup/batches.data.ts`). Exam n is batch 2022's semester n, so the module specs can go on saying "semester n"; batch b is then in semester n − 2 × (b − 2022). Functions and page methods for one batch take a last parameter `batch` (default 2022); those for a whole exam (`...OfSemester(n)`, `ensureSemester(n)`) cover every batch in it. Report keys of other batches start with the year ("2023 ...").
- **Papers shared by seniors and juniors:** three planned arrears are cleared in the exam where the batch below writes the subject as regular (Bharath CS2002 exam 4, Balaji Krishnan EC1002 exam 5, Gokul Nath CS1002 exam 7): one Q.P. code, one date, one attendance sheet and dummy number range, results per batch. Neighbouring batches write on alternate days, so nobody has two papers in a session.
- **A new batch in Programmes & Branches** is made from the batch before it: New Batch > (add the year in Entity Setting) > Save, then "Bring the categories of ..." and "Bring the branches of ...". Every batch follows regulation 2022. Subjects and students of each batch are loaded like batch 2022's.
- **Register numbers of lateral entry students** start at 301 ("Lateral entry" in the numbering dialog). A student who rejoins keeps the old number.
- **Subjects are loaded by the Subjects screen's Excel import** when missing (one workbook per branch), then every one is opened on the form and checked. About 100 subjects through the form would take most of an hour.
- **A recorded transfer or rejoin sets the student's "semester admitted"** to the movement's semester, and the nominal roll leaves a student off every cycle before that semester. Movements are therefore real-time events: record them only when the batch reaches that semester, or the student vanishes from earlier rolls.
- Register numbers are generated per branch in name order (then admission number) through Students > More actions > Register numbers; the institution code must be set first.
- **Transfers and rejoins are permanent history** (no delete in the UI; the student record cannot be deleted afterwards either). Module 08 therefore never creates students: it moves ONE existing batch-2022 student (Meena Kumari, 22CSE006) CSE -> ECE -> CSE and rejoins her after a break, each step recorded once under a fixed reference (E2E-TR-001, E2E-TR-002, E2E-RJ-001) and only verified on later runs. **Side effect: recording a move sets the student's mode of admission to Transfer/Rejoin, so she is no longer a "regular" student.** From semester 7 on, any module that counts regular students of CSE (nominal roll, strength report, register-number dialog) must expect 5 regular + 1 non-regular, not 6; before it, 6 regular. The Students spec allows for both.
- **The moves are semester-7 events, not setup** (`MOVEMENT_SEMESTER`, dated July–August 2025). A move also sets her "semester admitted" to 7, which keeps her off every nominal roll before semester 7. So `ensureTransferRejoin` refuses unless the batch's current cycle is semester 7 or later, module 08's spec skips itself until then (reason in the report), and the full flow records the moves at the start of semester 7 (`utils/flow/conductSemester.ts`), after semesters 1–6 were conducted with her on the rolls. Do not record them on a database whose earlier semesters are still to be conducted.
- **Exam cycles cannot be edited or deleted** (Exam Settings). The data set adds the 8 end-semester cycles of batch 2022 (semester 1's is made current when added on a fresh system); the make-current test switches to another one and back to whichever was current, in a try/finally. Databases that ran the earlier data set also hold END SEMESTER NOV/DEC 2026 and SUPPLEMENTARY DEC 2026: harmless, but make sure neither is left current (a fresh scratch DB is better). Number settings ignore typing above the maximum, negatives and fractions (the box keeps its old value); below-minimum and empty values are refused by the server as "<label>: Must be at least N" / "<label>: Enter a number".
- **Dev version matched: `main` 5d09268 and `perinbaraj-dev` 0058d8b (2026-12-29; two commits ahead of main, client only, see trap 20).** Run migrations (`npm run db:deploy`), rebuild `@ems/shared`, `npm run db:generate` after pulling.
- **Batches and regulations are lists in Setup > Entity Setting** (`/setup/academic-masters`, `EntitySettingPage.ensureYear`). A batch must be listed there before any Batch drop-down offers it; `ensureLevel` does this first. The Programmes form Batch/Regulation are now drop-downs (`#p-academic-year`, `#programme-batch` for the list filter).
- Subjects now require **Exam fee and Arrear fee** (form ids `#s-examFee`, `#s-arrearFee`; import columns `Fees`, `ArrearFees`); they are in the subjects data file.
- Delete is refused for records in use (e.g. staff who handle subjects). A department or board added through "+" on Staff or Subjects is deleted on Entity Setting, while nobody uses it.
- **Full classes** (100 per department). The named students keep their planned stories; their classmates are made up (`test-data/setup/class-list.data.ts`: unique names, sections, personal details) and loaded by one Excel import per batch. Register numbers go in name order; batch 2022's lateral entrant is 22CSE101 (serial 301). Theory scripts are entered in bundles of 30 per Q.P. code, internal marks by Excel import when more than 20 cells are empty. A session takes as many halls as it needs, in a fixed order (`planOf`; up to 405 students in 13 halls). Dummy number blocks hold 1,000 per paper. Screens are checked a whole class at a time (`utils/table.ts`); forms, application forms and grade sheets are opened only for the sampled students (`isSampled`).

## 7. Traps already hit (read before debugging)

0. **Confirmations are the app's own dialog now**, not `window.confirm`. `page.once('dialog')` sees nothing. Use `onceConfirm(page, d => ...)` from `utils/confirm.ts` BEFORE the click (`d.message()`, `d.accept()`, `d.dismiss()`). After a Cancel, return `d.dismiss()` from the handler and await the promise `onceConfirm` returns; a leftover click otherwise fails a later, unrelated test. Validation refusals are now shown beside the field as `role=alert` lines (no "That could not be done." heading for field errors): assert them with `page.expectRefusal(text)` (BasePage). Required labels carry a "*" (e.g. "Semester no. *"), so exact `getByLabel` fails: use a regex or the id.

1. **Shared page keeps state between tests.** A search box or filter left over from the previous test hides rows. Start tests with `open()` (a fresh `goto`) or clear the filter. (Students status-filter bug.)
2. **`locator.filter({ has: X })`: X is searched *inside* the row.** Build `X` from `page`, never from a parent locator that already scopes to the table, or it matches nothing. (Staff row locator.)
3. **List screens show "No ... yet" while data is still loading.** Wait for the screen's API response in `open()` (`page.waitForResponse(...)` set up before `goto`) before counting rows. (Staff.)
4. **The "More actions" menu can re-render under you** ("element was detached"). Click through a small retry (`expect(async () => {...}).toPass()`), see `StaffPage.clickMenuItem`.
5. **First record of a batch cannot be created from the form** on an empty system: the Subjects/Students "Academic year" filter only offers the current year plus years that already have records. Workaround used: load one opener row through the screen's own Excel import (it has a Year column), then use the form. (Reported to devs.)
6. **After any failed test Playwright restarts the worker**, which means a new browser and a new login. A red test therefore also slows the rest of the run.
7. **Duplicate labels**: `getByLabel('Year')`-style locators can match several controls; use `{ exact: true }`, scope with `getByRole('group', { name })`, or use ids. Tables: the list table is the first table; detail tables come after.
8. **Number/amount inputs**: `AmountInput` is a text field that accepts only digits and a limited number of decimals and shows values like `8.5`; compare numerically. Plain `type=number` inputs ignore some typing.
9. **Tool quirks on this machine (Windows)**: most source files use CRLF line endings, so a scripted search-and-replace with multi-line text silently matches nothing unless it normalises line endings (and checks that it matched); prefer the editor tools. Python is not installed (use node, sed, or the editor tools); `/tmp` is not `C:\tmp`; Git Bash and PowerShell have different syntax; the Playwright global setup prints a log line to stdout, which breaks piping `--reporter=json` (use `PLAYWRIGHT_JSON_OUTPUT_NAME`).
10. **Local DB hygiene**: if something half-created is blocking, fix it through the UI or a targeted SQL statement on the *scratch* DB only (container `ems-scratch-db`, port 5436). Never touch the owner's `ems-db-1`.
11. **The exam timetable data holds arrear lines too** (`timetableOf` adds the cycle's arrear papers, `arrear: true`). Anything that builds "regular" papers from it must filter them out, or an arrear is counted twice (the semester-2 attendance/dummy-numbering failure on QPCS1003).
12. **(Fixed in the app 2026-12-21)** Internal Test Timetable used to look subjects up by the cycle's year, so semester 3 on had no papers. It now uses the batch year and lists only Theory subjects (no labs, projects or internships): `testPapers` filters to Theory and `papersOffered` is only a guard now. Checked on 2026-12-24 for semesters 3-8: every written subject is on the CIA1, CIA2 and MODEL timetables of semesters 3-7, with attendance and internal marks as planned; semester 8 has only the project, so no written tests.
13. **Q.P. codes belong to one exam cycle (app change 2026-12-21).** Nothing carries over and a code used in another cycle is refused, so an arrear needs a NEW code: `qpCodeOf(subject, exam?)` gives `QP<code>` for the subject's own semester, `QP<code>A<n>` as an arrear in semester n's exam and `QP<code>S` in the supplementary exam. A date/session needs a code first (boxes stay disabled), so `ExamTimetablePage.ensureSupplementary` types the code first. Seating pattern `AB_BA` is now `BA_BA` ("B,A → B,A"); seating has a Shuffle option (not automated yet). Saved subjects have a locked code ("Change code" button), Programmes delete/remove messages were reworded.

14. **App main 5d09268 changed the exam process** (2026-12-23):
    - Internal tests and the Exam Timetable take **written papers only** (Theory, Theory-cum-practical). Labs and projects keep a Q.P. code and still appear in End Semester Attendance and Dummy Numbering, but **undated, listed after the written papers**.
    - **Mark Entry was split**: Theory Mark Entry by dummy number (`TheoryMarkEntryPage`, question-wise against the Q.P. template; our papers use the app's default 100-mark standard template), Practical Mark Entry by register number (`PracticalMarkEntryPage`), and Final Mark Review (`MarkEntryPage`, region "Final mark review": verify, then **Update** finalizes). VAL is now out of 100 and converted to the ESE maximum (`valuationMarkOf` in `mark-entry.data`). Data: `test-data/results/external-marks.data.ts`.
    - A DB that ran the old app keeps leftovers the new UI cannot remove: lab rows in the internal test timetable/attendance, and lab exam dates. On the scratch DB they were removed by targeted SQL (2026-12-23). Cycles published on the old app are read-only on the new entry screens and hold VAL on the ESE scale; the page objects accept both.
    - Exam application forms' list panel is now named "Exam application forms » Students".
    - Not handled yet: an absentee has no dummy number, so how the new screens record AB for a theory paper (first planned absence: semester 2) is still to be worked out.

15. **Several batches on one screen** (first run 2026-12-26):
    - Many screens open on the newest batch: always choose the batch, never rely on the default. Choose one filter at a time and wait for its list before the next, then check the batch is still the chosen one: Nominal Roll drops the batch when the major is chosen while the list is loading (section 9).
    - A shared paper has one line per batch with the same labels on the Exam Timetable (filter with `#tt-batch`) and on Examiner Appointments (told apart by the number of scripts); everywhere else it is one line with both batches' students in register number order.
    - **Never press Delete on a level, category or branch while there are several batches** (read from the app's code, not tried): it takes the batch on screen away from it, and from everything under it, without looking at that batch's students and subjects. The "cannot be deleted" test of module 01 skips itself then.
    - Some screens use the batch a student is in **now**, not the one at the exam: Internal Test Attendance (past sheets list someone who joined later as present), Final Mark Review, Practical Mark Entry, the grade sheet list. The data allows for it (`registeredLater`, `linesAfterMoves`).
    - With batches 2023 and 2024 in the college, their years are on Nominal Roll's year list, so the EP-01-R7 tests may pass although the app gap (section 9) is only hidden.
16. **Never reload or navigate straight after a click that saves.** The request may not have been sent yet and is cancelled: Entity Setting lost a new regulation that way in a full-class run (2026-12-26, passed by luck before). Wait for the save's response first.
17. **For long runs start the app server without its file watcher** (`npm run build -w @ems/server`, then `node dist/main.js` in `apps/server`; the client with `npm run dev -w @ems/client`). Under `nest start --watch` it restarted itself again and again during a run (2026-12-26, cause not found, OneDrive suspected), which signed the test browser out.
18. **The mark entry staff lists close on any scroll** (the app's `StaffPicker`), and the scroll that brings the box into view can reach the page after the list opened. Use `chooseStaff` (`utils/staffPicker.ts`), which tries again (2026-12-26, full classes).
19. **Transfer / Rejoin says "No students in this year and branch." on the right while the list on the left is still loading**, so a student looked up then seems to be missing (exam 7 with full classes, 2026-12-26). `show()` waits for "Loading…" to go. Look at both panels when working out what a screen shows while it loads.
20. **Single choices are radio buttons since `perinbaraj-dev` 53e90c2 (2026-12-28)**, tick boxes before it and still on `main` 5d09268. Find such an option with `choiceOption(scope, name)` (`utils/choice.ts`), which takes both; never `uncheck()` one (a radio cannot be unticked; Non-Letter Grades has "Neither" for that). Boxes where several can be ticked are still checkboxes. **Read-only fields** (Programme parent and Branch, a saved subject's code, the B.R.No.) are now a hidden input plus visible text that runs when it is too long: read the value from the input as before, the look through `readOnlyField` (`utils/readOnlyField.ts`), and expect the same text more than once on the page.

## 8. Module status (update this table when a module is finished)

Setup (`tests/setup`):

| # | Module | Status |
| --- | --- | --- |
| 01 | Programmes & Branches | done (14 tests with four batches) |
| 02 | Subjects | done (20 with four batches; course outcomes, migration to another course and Export all branches included) |
| 03 | Students | done (23 with four batches; photo: a large one made passport size, change, remove, refusals) |
| 04 | Non-Letter Grade Classes | done (15) |
| 05 | Semester Grade Scheme | done (10) |
| 06 | Final Classification Scheme | done (12) |
| 07 | Staff | done (22) |
| 08 | Transfer / Rejoin Handling | done (12); runs only once the batch is in semester 7 (skips before), recorded by the full flow at semester 7 |
| 09 | Exam Halls | done (14) |
| 10 | Holidays | done (19, with the printed list) |
| 11 | Institution Settings | done (17, with both signatures) |
| 12 | Exam Settings | done (22) |
| 13 | Result Publication | done (6) |
| 14 | Internal Test Settings | done (9) |
| 15 | User Privileges | done (16; four sign in as a second user: private details hidden from Read access, a denied module, an override past its date) |
| 16 | Entity Setting | done (13; batches, regulations, boards and departments; the short-year message fails on purpose, section 9) |

Exam Preparation (`tests/exam-preparation`):

| # | Module | Status |
| --- | --- | --- |
| 01 | Nominal Roll | done (23, with changes by hand and the printed roll; the past rolls of semesters 3-6 fail on purpose: EP-01-R7, section 9) |
| 02 | Exam Application Forms | done (7, with the printed forms) |
| 03 | Question Paper Code Assignment | done (9, with Auto-generate) |
| 04 | Question Paper Setting / Receipts | done (16, with "Use existing"; the duplicate reference number test (EP-05-R5) and the "earlier cycles" test fail on purpose, section 9) |
| 05 | Examiner Appointments | done (12, with the printed letter; the duplicate reference number test fails on purpose: wrong message, section 9) |
| 06 | Exam Timetable | done (21, with the printed timetable; the generated timetable's rules, clash check and a student's own timetable, all left unsaved) |
| 07 | Internal Test Timetable | done (12) |
| 08 | Seating Plans & Reports | done (14, with patterns, shuffle and the three printed reports; halls-too-small fails on purpose: EP-09-R5, section 9; uses a temporary hall "Hall TMP SEAT", deleted afterwards) |
| 09 | Practical Exam Schedules | done (15, with the cover sheet and Excel report; temporary sittings only, semester 7 ECE lab. 4 fail on purpose in a separate non-serial group: the remove prompt opens behind the dialog, and EP-10-R5 Sunday / holiday / written-paper clash, section 9) |
| 10 | Duty Allotments & Claims | done (14, with the Excel file; temporary duties only; sets four remuneration rates on Institution Settings and puts them back. The cross-cycle duty test fails on purpose: EP-11-R1, section 9) |
| 11 | Internal Test Attendance | done (18, with the report, Excel file and booklet labels; the elective sheet test and, once a lateral entrant has joined, the semester 1 CSE sheet test fail on purpose: EP-12-R2, section 9; both sit in a group of their own so they do not stop the rest) |
| 12 | End Semester Attendance | done (10, with the printed report and the list of absentees) |
| 13 | Dummy Numbering | done (13, with stickers and book reference slips; Sequence shuffle is refused for a small class and checked run by run for a full one) |
| 14 | Internal Marks Processing | done (12, with the printed list; the published-mark test fails on purpose: EP-15-R7, section 9; the no-roll test skips while every cycle offered has a roll) |
| 15 | Question Paper Template | done (9; edits only on a temporary paper: a copy of CS1001 with the Q.P. code QPTEMPLATE1, removed again; its rules EP-16 are still DRAFT) |

Results (`tests/results`):

| # | Module | Status |
| --- | --- | --- |
| 01 | Theory Mark Entry (by dummy number) | done (9, with the printed statements; unlocks the supplementary sheet with a reason to try the refusals, then uploads the same marks again: owner's choice 2026-12-24) |
| 02 | Practical Mark Entry (by register number) | done (12, with the printed statement and attendance sheet; 7 need `EMS_THROWAWAY_DB`: the right to unlock, unlocking with a reason, refusals of an open sheet, record and practical marks apart, a corrected mark up to its new result) |
| 03 | Final Mark Review (consolidated) | done (6, with the exported mark sheet; the supplementary test fails on purpose: internal mark not carried, section 9) |
| 04 | Moderation | done (13, with the printed run; Run previews only: every semester against the plan, a larger allowance / per-subject cap, arrears and absentees never eligible, published semesters locked) |
| 05 | Individual Mark Entry | done (10; lookups by register / admission / roll number, the shared-roll refusal, registered subjects only, published cycle locked; 5 need `EMS_THROWAWAY_DB`: marks above the maximum, corrected marks, a withheld result) |
| 06 | Consolidated Grade Sheet | done (15, with which signatures are printed and the TOP / LEFT shift; 4 need `EMS_THROWAWAY_DB`: Print, Print duplicate and their refusals) |

Reports (`tests/reports`):

| # | Module | Status |
| --- | --- | --- |
| 01 | Student Strength Abstract | done (6 kinds of check, 13 tests, with the printed report) |

**Full classes, 100 students per department: setup and exams 1–8 all pass (2026-12-29, all four batches, freshly reset scratch DB, app main 5d09268).** Headed, no slowMo: setup 2.5 min, the exams 9.6, 10.9, 19.9, 20, 27.5, 27.1, 45.7 (another run shared the PC) and 28.9 min. Checked in the database after every exam: 801 students, 24,912 papers, and every mark, result, arrear, seat, dummy number and date as planned. On the way the run stopped at exams 3, 4 and 7 (twice) on timing or restart problems in the automation, all fixed (traps 16, 18, 19, and Meena's moves half recorded: `isBetweenMoves` in `StudentsPage`). **Every module spec was then run on that database (2026-12-29):** Setup 283 tests with Results and Reports, no failure; Exam Preparation fails only on the known app gaps (section 9). **Second run of the full flow (2026-12-30, on two copies of that database, setup and exams 1–4 on one, 5–8 on the other):** all pass, every ensure says `verified`, and the copies' data stays the same as the original's (only logins, the audit log and the current cycle differ). Setup took 1.7 min, the exams 2.5 to 7 min each. **Supplementary exam (same day, on the copy after exam 8):** cycle, rolls, timetable, attendance, dummy numbers and theory mark entry pass, created on the first run and verified on the second; it stops at Final Mark Review on the known missing internal mark (section 9: Divya Lakshmi is 731222104019 in the full classes). **Not run:** the steps after that and graduation.

**Dev branch `perinbaraj-dev` 0058d8b (2026-12-29, small classes):** the specs it affects (Setup 01–04, 07, 09, Exam Preparation 01, 08, 13, Results 01–03, 05) pass, 150 with only the known EP-09-R5 failure, and setup plus exams 1–2 pass from an empty database. The same specs pass on `main`, where the two tests of the new features (Neither, running text) skip themselves.

**Several batches with the small classes: setup and exams 1–8 all pass (2026-12-26, all four batches, freshly reset scratch DB, app main 5d09268).** Headed, no slowMo: setup about 3 min, the exams 4.3, 5.0, 8.2, 10.2, 13.7, 11.8, 15.4 and 13.3 min. Also checked directly in the database: 41 students, 1,271 papers, and every mark, result, arrear, seat, dummy number and date as planned. The first run needed two fixes, both because of app gaps (section 9): choosing the batch on Nominal Roll, and the "(+1)" after a paper's name. The supplementary exam and the second run of the whole flow were done later with full classes (above). The module specs were run on that database on 2026-12-26 to 29: only the known app gaps (section 9) fail. Data, page objects, ensure helpers, the full flow and the Setup specs 01, 02, 03 and 08 handle batches 2022–2025, and batch 2022's data is unchanged with `EMS_BATCHES=2022`. To run it from scratch: a freshly reset scratch DB (published exams are locked, so new batches cannot join them), then the full flow with all four batches. Exams 1–4 are the two-batch stage by themselves, a good place to stop and look: `--project=full-flow -g "setup:|exam [1-4]:"`, then `-g "exam [5-8]:"`. One reset is enough: the earlier exams' data does not change when a later batch joins. The owner confirmed the multi-batch rules on 2026-12-26: seniors write an arrear with the juniors on the same question paper (SH-ARR-R12), two batches share an exam day (EP-07-R10), different years may share a hall (EP-09-R8), every batch keeps its own results and grade sheets and all are published together (SH-CAL-R13), lateral entry numbers carry the class's year and start at 301 (SH-REG-R9), a rejoined student keeps the old number (SH-REG-R10), and a lateral entrant's CGPA counts semesters 3 to 8 (RS-03-R8). Still open: one examiner appointment for each batch of a shared paper (EP-06), a grade sheet before the last semester (RS-03), deleting a batch's programme details (SU-01-R9), years sharing a bench (EP-09-R8a).

**Coverage (2026-12-31): all 38 screens that work.** Every one has its own spec (Entity Setting was the last, 2026-12-31); the Faculty Dashboard is not built in the app yet. The counts for Setup 01–12 are from real runs, which include tests generated in loops, the rest are tests written in the file. None is left "full flow only". Login smoke tests (`tests/smoke`, `tests/ui/login`) pass.

Full flow (`tests/full-flow/full-flow.spec.ts`): runs the whole Setup chain, then semesters 1–8 from `semesterSteps(n)` in `utils/flow/conductSemester.ts` (make the semester's cycle current → that semester's events, e.g. the semester-7 moves → its exam process, with the Student Strength Abstract report checked after each roll), then the end of the batch's life:
- after semester 8's results: every consolidated grade sheet as the results stand (Divya Lakshmi still has CS7002, so she is warned and cannot be printed);
- **supplementary exam** (`supplementarySteps()`, SUPPLEMENTARY JUN/JUL 2026): add the cycle and make it current → arrears-only nominal roll (`NominalRollPage.ensureSupplementary`) → date the arrear paper (`ExamTimetablePage.ensureSupplementary`, Q.P. code carries over by itself) → attendance → dummy numbers → mark entry → individual mark entry → publish (20 Aug 2026). Left out on purpose: Q.P. setting/examiner appointments (done for the paper's first exam), seating (one candidate), moderation (the app never moderates an arrear), internal tests (screens offer end-semester cycles only);
- **graduation** (`graduationSteps()`): every grade sheet complete, CGPA and classification, Print enabled (never clicked).
`AUTOMATED_THROUGH_SEMESTER` is 8; anything past it is `fixme` so the batch never moves past a semester it has not sat. Run status: setup and semesters 1–2 passed on 2026-12-17 against the app at 658c25b. After pulling the app to `main` 5d09268 (2026-12-23: new Q.P. codes per cycle, timetable by day order, reworked mark entry) setup and semester 1 pass again (2026-12-23, 2.2 min headless, no slowMo). Mark entry was rebuilt for the new screens (see trap 13); on the scratch DB semesters 1–2 were published on the old app, so the new entry screens have only been run read-only there: their entry path first runs in semester 3 or on a fresh DB. **On a freshly reset scratch DB (2026-12-23/24, headed, no slowMo): setup and semesters 1–8 all pass** (run one by one: 2.5–6 min each), with the absentee check skipped (section 9). The supplementary exam runs up to Final Mark Review (section 9); its mark entry uses the new screens. Graduation has not been run yet.

**Print, Excel and template tests (2026-12-30, full classes, two copies of the database after exam 8, app main 5d09268):** every spec that got new tests was run in full, headed. Only the known app gaps (section 9) fail, and both copies' exam data stayed the same as the original's. To try one of these tests alone with `-g`: the duty Export test needs the tests before it (they allot its duties). Two browsers at once is the limit on a PC with 16 GB of memory.

**Printouts are checked without the print dialog** (it blocks a headed run): `utils/print.ts` swaps the browser's print for a stand-in and returns what would be on paper (`capturePrint` its text, `capturePrintedSheets` sheet by sheet, `capturePrintedFrame` for Holidays, `capturePrintedPage` for a screen that prints itself: its text, its tables with what stands in the boxes, and `cutOff`, the panels that do not fit an A4 page). Downloaded Excel files are read with `readSheetRows` (`utils/excel.ts`).

Not covered yet: handling staff of a subject (the app has the section switched off). Waiting for the app (section 9): the supplementary results and graduation, and AB for an exam absentee.

**Pictures in tests** are made by `utils/picture.ts` (a plain one, a photo-like one over 1 MB, a damaged one), so no picture files are kept in the repo. Signatures and their print switches are put back after each test (`readSignatures` / `restoreSignatures`).

## 9. Findings already reported to the owner (for the dev team)

- Subjects/Students year filter limitation on an empty system (trap 5).
- The right-hand panel title is hard-coded as "Dashboard" in `NonLetterGradesPage`, `SchemePage` (Semester Grades and Final Classification), `StaffPage`, `ExamHallsPage` and `HolidaysPage`.
- (2026-12-16, perinbaraj-dev) Programmes screen never passes `fieldErrors` to `ProgrammeForm`, so a refused save (e.g. missing code) shows no message. Students form: the generic text-field helper omits `error`, so Full name / Admission no. / Email / Aadhaar refusals show nothing. Both tests assert only "still editing, nothing saved" until fixed.
- The "Must change password" flag appears not to be enforced.
- The dev team's own spec for the valuation scheme is stale because that form section is hidden.
- (2026-12-18) Internal Test Timetable filtered subjects by the cycle year (trap 12): fixed by the devs on 2026-12-21.
- (2026-12-23, main 5d09268) **An exam absentee never gets AB** (rules EP-13-R5, RS-04-R3a, confirmed by the owner: AB comes automatically from End Semester Attendance). The app leaves the result blank: no dummy number → no theory sheet row → Final Mark Review won't finalize → Individual Mark Entry refuses. Seen on Naveen Kumar (731222106002, EC2002, semester 2). **Skipped for now on the owner's instruction:** `SKIP_ABSENTEE_AB_CHECK` in `test-data/results/marks-plan.data.ts` accepts his blank, unfinalized result (Final Mark Review, Individual Mark Entry: "Not finalized") and drops his planned semester-3 arrear, because the app never carries a pending result forward. The app's consolidated grade sheet also ignores pending attempts, so his EC2002 counts as neither cleared nor not cleared and he stays "first attempt"; the expected grade sheet (`attemptsAt` in `grade-sheet.data.ts`) does the same while the switch is on. Set it to `false` once the app is fixed.
- (2026-12-24, main 5d09268) **A supplementary candidate never gets a result** (rule SH-ARR-R6 / EP-15-R6, confirmed by the owner: an arrear's internal mark is carried over automatically). The app does not carry the CIA, and Internal Marks Processing offers semester cycles only, so the CIA can be neither carried nor entered; Final Mark Review cannot finalize a result without it. Seen on Divya Lakshmi (731222104004, CS7002, SUPPLEMENTARY JUN/JUL 2026: VAL 67 → ESE 40, CIA empty). The supplementary exam test **fails on purpose** (owner's choice) until the app is fixed; graduation cannot pass before that. Also note: in semesters 2–8 the flow still types arrear internal marks again on Internal Marks Processing, which the confirmed rule says nobody should have to do.
- (2026-12-24, main 5d09268, seen in code) **Internal marks of a published cycle can still be changed** on Internal Marks Processing: nothing there checks publication. Rule EP-15-R7, confirmed by the owner: once published, internal marks are frozen until the results are unpublished. The Internal Marks Processing spec asserts the refusal and fails until fixed (it restores the mark if the app saves it).
- (2026-12-24, main 5d09268) **Examiner Appointments: a duplicate reference number gets the wrong message** (EP-06-R5): "This examiner is already appointed for this subject." instead of "That reference number is already used in this cycle.". The save is refused; only the wording is wrong. **Question Paper Setting has the same mistake** (EP-05-R5): "This set of the paper already has a request. ..." for a duplicate reference number.
- (2026-12-24) **Seating: halls too small** (EP-09-R5, confirmed): the screen shows only a count of unseated students (no names), and Save asks "Save anyway?" and then saves the incomplete plan; the server does not refuse it.
- (2026-12-24) **Internal Test Attendance: an elective sheet lists every student of the branch** (EP-12-R2, confirmed): CS5004 shows 6, though nobody registered for it. The full flow saved attendance for all of them at the semester 5-7 electives.
- (2026-12-24) Questions recorded in the business-logic app, not yet answered: a past cycle shows the subject's latest Q.P. code (CS1003 shows QPCS1003A2 on semester 1, EP-04-R1 DRAFT; the attendance spec accepts either); internal marks with too many decimals are rounded, not refused; MODEL (no attendance) is still offered on Internal Test Attendance.
- (2026-12-24) **Practical Exam Schedules:** "Remove this sitting?" opens behind the modal sitting dialog and cannot be clicked (a user must press Esc first; the page object does that so clean-up works). EP-10-R5 (confirmed): sittings on a Sunday, a holiday and in the students' written-paper session are all saved. Nothing checks that every registered student has a sitting (EP-10-R1, code only).
- (2026-12-24) **Duty Allotments:** the same person can be given a duty in the same date and session through a second exam cycle (EP-11-R1, confirmed); the one-duty check is per cycle only.
- (2026-12-26, main 5d09268, seen in the first run with several batches) **Nominal Roll: the batch jumps to the newest one.** Choosing the major while the roll of a batch just chosen is still loading drops that batch (the trace shows the second request going out without `batchYear`), so the newest batch's roll comes up. `NominalRollPage.show` waits for each choice to load, as a person would, and checks the batch at the end.
- (2026-12-26, main 5d09268) **Exam Timetable: papers of a batch that is not writing them.** `exam-schedule.service.ts` takes subjects "offered in the cycle's year" (`academicYear: cycle.year`, a batch year), the same mix-up as trap 12. So the newest batch's later semesters get the Q.P. codes and dates too. Hidden on the screen, but the exported Excel has them as extra lines with 0 students (11 of 33 for exam 3, 12 of 38 for exam 4), and End Semester Attendance and Dummy Numbering show "(+1)" after the subject (`paperNameText` checks the name only).
- (2026-12-26, main 5d09268) **Internal Test Attendance: past sheets change when students move** (EP-12-R2). A sheet lists the class as it is today, not who wrote the test: after exam 8, 66 of the 404 saved sheets show other students. Vasanth Kumar (joined in semester 3) is on semester 1's sheets as present; Manoj Prabhu (now with batch 2024) is missing from batch 2023's and shown as present on batch 2024's. Checked through the screen's own call; the saved attendance is still stored, but Save would replace it (dev code).
- (2026-12-24, seen in the code only, not tried) **Programmes & Branches: Delete takes a batch away unchecked** (SU-01-R9, trap 15).
- (2026-12-31, main 5d09268) **Entity Setting: a year with fewer than four digits gets the wrong message**, "Something went wrong. Please try again." instead of "Enter a year such as 2025.". The year is refused; its test fails until the wording is fixed. This screen also still asks "Are you sure?" in the browser's own window (`page.once('dialog')`, not `onceConfirm`).
- (2026-12-31, main 5d09268) **Question Paper Setting: "This subject in earlier cycles" lists later exams too** (EP-05-R7, DRAFT): CS1003 opened for NOV/DEC 2022 shows its requests for APR/MAY 2023 and NOV/DEC 2023 to 2025. Its test fails until fixed.
- (2026-12-30, main 5d09268) **Printed lists without a title:** Internal Marks Processing prints no title at all (no exam, batch or department), and Moderation prints the batch and semester but not the exam. Asked in the business-logic app (EP-15-Q4, RS-01-Q3); no test asserts it yet. Also: the printed marks list holds 10 subjects at most (the widest so far, exam 4 CSE with its arrears, just fits); by the measured widths an 11th would be cut off at the paper's edge without a warning (worked out, not seen).
- (2026-12-24) **Nominal Roll: past rolls out of reach.** "For the exam held" lists the batches' years plus the current cycle's year (2022 and 2025 here), so the saved 2023 and 2024 rolls cannot be opened once the batch has moved on. `ensureNominalRoll` (and `ensureInternalMarks`, which calls it) therefore fails for semesters 3-6 on a finished database. Breaks EP-01-R7 (confirmed by the owner: past rolls stay viewable). The Nominal Roll spec asserts it for every past semester; semesters 3-6 fail until fixed.

## 10. When you finish a piece of work

Report briefly and plainly: tests added and their pass/fail, the verify-path result, anything skipped, new findings for the devs, and what comes next. Ask before committing. Keep this file current: update section 8 and add any new trap to section 7.
