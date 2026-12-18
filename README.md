# Playwright Automation Framework

Enterprise-grade UI + API test automation using **Playwright + TypeScript**, Page Object Model, custom fixtures, multi-environment config, Allure/HTML/JUnit reporting and CI/CD.

The sample tests target the public demo apps [saucedemo.com](https://www.saucedemo.com) and [jsonplaceholder](https://jsonplaceholder.typicode.com). Replace URLs in `config/env.*.ts` and the page objects to point at your application (EMS).

## Setup

```bash
npm install
npm run install:browsers
cp .env.example .env     # then edit credentials
```

## Running

| Command                                          | Purpose                                       |
| ------------------------------------------------ | --------------------------------------------- |
| `npm test`                                       | All projects (default env `qa`)               |
| `npm run test:smoke`                             | Smoke suite                                   |
| `npm run test:ui` / `test:api` / `test:e2e`      | A single suite                                |
| `npm run test:cross`                             | UI on Chromium, Firefox, WebKit               |
| `npm run test:staging`                           | Choose environment (`dev` / `qa` / `staging`) |
| `npm run test:headed` / `test:debug`             | Local debugging                               |
| `npm run report`                                 | Open HTML report                              |
| `npm run allure:generate && npm run allure:open` | Allure report                                 |
| `npm run lint` / `format` / `typecheck`          | Quality gates                                 |

## Architecture

- **config/** - per-environment settings; `TEST_ENV` selects one. Secrets only via `.env`/CI secrets.
- **pages/** - Page Objects (extend `BasePage`); locators + actions only, **no assertions on business rules in specs' behalf beyond `expect*` helpers**.
- **components/** - reusable widgets (Header, DataTable).
- **fixtures/** - `base.fixture` injects page objects; `auth.fixture` reuses saved login session.
- **utils/** - API/DB helpers, logger, data generators, data readers.
- **test-data/** - external JSON/CSV data for data-driven tests.
- **global/** - one-time setup (auth session) and teardown.
- **tests/** - `ui`, `api`, `e2e`, `smoke`, each mapped to a Playwright project.

## Conventions

- Locators: `getByTestId` / `getByRole` first; no `waitForTimeout`, no XPath unless unavoidable.
- Specs use fixtures, never instantiate pages directly; one behaviour per test; tests are independent.
- Tag with `@smoke` etc. and use `--grep`.
- No `console.log` - use `utils/logger`.
- Never commit `.env`, `auth/*.json`, reports.

## CI/CD

`.github/workflows/playwright.yml`: lint + typecheck, then tests sharded 3 ways, artifacts (reports, traces) uploaded. Configure secrets `STANDARD_USER`, `STANDARD_PASSWORD`, `API_TOKEN`. Docker: `docker build -t pw . && docker run --rm pw`.

## Jenkins (local)

The [Jenkinsfile](Jenkinsfile) runs the suite on a local Windows Jenkins, straight from the project folder (no Docker).

1. Start EMS (front-end `:5173`, API `:4000`) and make sure `.env` has `ADMIN_PASSWORD`.
2. In Jenkins create a *Pipeline* job `EMS-Automation-Tests`. Use *Pipeline script from SCM* (Git, repo path of this folder, branch `master`, script path `Jenkinsfile`) or paste the file into *Pipeline script*.
3. *Build with Parameters*: pick `COMPONENT` (one spec file or `all`), `TEST_ENV` and the EMS URLs.
4. Results: JUnit trend on the job page, and archived `reports/` (HTML, Allure, JUnit) and `test-results/` (traces, videos).

`HEADED` shows the browser; that only works if Jenkins runs as your logged-in user, not as a Windows service. After adding a spec file, add it to the `COMPONENT` list.
