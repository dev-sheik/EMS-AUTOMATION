# Setup prompt: EMS app + Jenkins CI + email reports (replay on a new machine)

Paste everything below this line into a fresh Claude Code session on the new machine,
after filling in the placeholders marked `<<...>>`.

---

## Task

Set up the EMS project with a local Jenkins CI pipeline and email reporting, exactly as follows.

### 1. Prerequisites to check/install
- Node.js 20+ and npm
- Docker Desktop, running
- Git

### 2. Clone the two repos
```
git clone https://github.com/srinivasansuit/ems.git <<path-for-app>>
git clone https://github.com/dev-sheik/EMS-AUTOMATION.git <<path-for-tests>>
```

### 3. Stand up the EMS app
In the `ems` repo:
```
npm install
cp .env.example .env
# Replace JWT_ACCESS_SECRET in .env with:
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
npm run db:up
npm run db:generate
npm run db:deploy
npm run db:seed      # prints the admin password ONCE — save it
npm run dev          # client on :5173, server + API on :4000
```
If a Postgres container for this project already exists on port 5435 from a previous
setup, reuse it (`docker exec <container> psql -U ems -d ems -c "\dt"` to check) instead
of creating a duplicate — just skip `db:up`/`db:seed` and go straight to `db:generate`
+ `db:deploy`.

### 4. Install the Playwright automation repo's own deps (optional — Jenkins installs its own copy)
In the `EMS-AUTOMATION` repo:
```
npm install
npx playwright install chromium
cp .env.example .env
```

### 5. Allow Jenkins (in Docker) to reach the app's dev server
Edit `apps/client/vite.config.ts` in the `ems` repo — add to the `server` block:
```ts
allowedHosts: ['host.docker.internal'],
```
(Vite refuses requests from unrecognized hostnames by default; the Jenkins container
reaches the host machine via `host.docker.internal`, which must be allow-listed.)

### 6. Run Jenkins in Docker
```
docker volume create jenkins_home
docker run -d --name jenkins -p 8080:8080 -p 50000:50000 -v jenkins_home:/var/jenkins_home --restart unless-stopped jenkins/jenkins:lts
docker logs jenkins   # grab the initial admin password, printed once
```
Open http://localhost:8080, unlock with that password, install suggested plugins,
create your own admin user (I never need or see those credentials — everything else
below is done by dropping Groovy scripts into Jenkins' own init folder, which runs
with full privileges and needs no login).

### 7. Install Node.js + Playwright's browser deps inside the Jenkins container
```
docker exec -u root jenkins bash -c "apt-get update && curl -fsSL https://deb.nodesource.com/setup_22.x | bash - && apt-get install -y nodejs npm"
docker exec -u root jenkins bash -c "apt-get install -y libnss3 libnspr4 libatk1.0-0 libatk-bridge2.0-0 libcups2 libdrm2 libdbus-1-3 libxkbcommon0 libxcomposite1 libxdamage1 libxfixes3 libxrandr2 libgbm1 libasound2 libpango-1.0-0 libcairo2 fonts-unifont fonts-liberation libatspi2.0-0"
docker exec jenkins bash -c "cd /tmp && npx -y playwright@1.49.0 install chromium"
```
(`playwright install-deps` fails on this Debian image because two legacy font package
names no longer exist there — install the real libraries by name instead, as above.)

### 8. Install two Jenkins plugins
```
docker exec jenkins jenkins-plugin-cli --plugins nodejs:latest
docker exec jenkins jenkins-plugin-cli --plugins uno-choice:latest
```
(`git`, `workflow-aggregator`, `mailer`, `email-ext` already ship with the suggested
plugin set.)

### 9. Create the Jenkins job via a Groovy init script
Write `/var/jenkins_home/init.groovy.d/ems-automation-job.groovy` inside the container
(copy with `docker cp`, then `docker exec -u root jenkins chown jenkins:jenkins <path>`,
then `docker restart jenkins` to run it). The script must:
- Build a `COMPONENT` choice parameter listing every file under `tests/**/*.spec.ts` in
  the EMS-AUTOMATION repo, plus `all` as the first choice.
- Define a declarative pipeline (`WorkflowJob` + `CpsFlowDefinition`) with stages:
  Checkout (git clone EMS-AUTOMATION, branch `master`) → Install deps (`npm ci`) →
  Install Browsers (`npx playwright install chromium`) → Run Tests (`npx playwright
  test` or `npx playwright test "<component>"` depending on the parameter, with
  `TEST_ENV=qa`, `EMS_BASE_URL=http://host.docker.internal:5173`,
  `EMS_API_URL=http://host.docker.internal:4000/api`, `ADMIN_LOGIN=admin`, and
  `ADMIN_PASSWORD` injected via a Jenkins credential named `ems-admin-password`).
- Create that `ems-admin-password` credential (Secret Text) as a placeholder if it
  doesn't exist yet — the real EMS admin password must be set in Jenkins afterward
  (Manage Jenkins → Credentials), never hardcoded in the script.
- `post { always { archiveArtifacts 'reports/**'; junit 'reports/junit.xml' } }`
  (note: `reports/junit.xml` directly, not a `junit/` subfolder — check
  `playwright.config.ts`'s `reporter` entry for the actual path on this repo).

**Groovy gotcha to avoid:** build the pipeline script as a Groovy string using triple
*single*-quotes (`'''...'''`), not triple double-quotes. Single-quoted strings in
Groovy don't interpolate `${...}`, so the embedded Jenkinsfile's own `${params.X}`
and `${env.X}` survive untouched for the *pipeline* to interpolate at run time —
otherwise the outer init script tries (and fails) to resolve `params`/`env` itself,
and separately, raw `\n` inside a single-quoted string still becomes a literal
newline (escape it as `\\n` if it needs to survive as literal `\n` text for a nested
double-quoted Jenkinsfile string).

### 10. Add email reporting
Write `/var/jenkins_home/init.groovy.d/email-smtp-config.groovy` (same deploy method
as step 9) configuring both plugins via their real Descriptor setters — verified by
reflection, not guessed:
- `hudson.tasks.Mailer.DescriptorImpl`: `setSmtpHost`, `setSmtpPort('587')`,
  `setUseSsl(false)`, `setUseTls(true)`, `setSmtpAuth(user, pass)`, `setAdminAddress`,
  `setReplyToAddress`, `setCharset('UTF-8')`.
- `hudson.plugins.emailext.ExtendedEmailPublisherDescriptor` — fetch it with
  `Jenkins.get().getDescriptorByType(...)`, **not** `getDescriptor(...)` (that one
  returns null for this class): `setSmtpServer`, `setSmtpPort('465')`,
  `setUseSsl(true)`, `setSmtpUsername`, `setSmtpPassword`, `setSmtpAuth(user, pass)`,
  `setDefaultRecipients`, `setDefaultSuffix`, `setCharset('UTF-8')`.

SMTP account for both: `<<SMTP_SENDER_EMAIL>>` (Gmail), auth with a **Google App
Password** (not the normal account password — generate one at
myaccount.google.com/apppasswords, needs 2-Step Verification on): `<<SMTP_APP_PASSWORD>>`.

Then add an `emailext(...)` step to the job's `post { always { ... } } }` block
(from step 9), sending to `<<REPORT_RECIPIENT_EMAIL>>` with the build result, link,
and component in the subject/body, attaching `reports/junit.xml`.

### 11. Validate everything end-to-end before calling it done
Don't just create the job and assume it works — actually trigger it and read the
result. Since there's no browser tool and no Jenkins login available to the agent,
trigger builds via a **temporary** second init script
(`zz-trigger-test.groovy`, `job.scheduleBuild2(0, new ParametersAction([...]))`),
`docker restart jenkins` to fire it, then read
`/var/jenkins_home/jobs/<job>/builds/<N>/log` directly with `docker exec ... cat`
(strip ANSI/base64 noise with
`sed 's/\x1b\[[0-9;]*m//g' | grep -v '^\[8mha'`). Confirm:
- The checkout/install/browser stages succeed.
- The app under test is actually reachable (`curl` from inside the container).
- The `emailext` step logs `Sending email to: ...` with no SMTP/auth exception
  right after it.
Delete the temporary trigger script once confirmed — leaving it in place would
re-trigger a build on every future Jenkins restart.

### Known gaps to flag back to the person, don't silently assume
- The `ems-admin-password` Jenkins credential starts as a placeholder; tests that need
  to sign in will fail until the real password is set.
- `host.docker.internal` only resolves like this on Docker Desktop (Mac/Windows). On
  Linux Docker, add `--add-host=host.docker.internal:host-gateway` to the `docker run`
  command instead.

---

Fill in before sending: `<<path-for-app>>`, `<<path-for-tests>>`, `<<SMTP_SENDER_EMAIL>>`,
`<<SMTP_APP_PASSWORD>>`, `<<REPORT_RECIPIENT_EMAIL>>`.
