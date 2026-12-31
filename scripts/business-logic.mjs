#!/usr/bin/env node
/**
 * The link between this automation and the EMS business-logic app (plain-text rules, one file per menu module).
 * Automation is written from the business rules, not from the dev code (CLAUDE.md, rule 9).
 *
 *   npm run logic -- <spec path | module key | code>   print a module's business logic before writing its automation,
 *                                                      e.g. npm run logic -- tests/setup/07-staff.spec.ts, -- staff, -- SU-07
 *   npm run logic:check                                every spec -> its logic file, with DRAFT / CONFIRMED / open questions;
 *                                                      fails when a spec has no logic file
 *
 * Where the business-logic app is: EMS_BUSINESS_LOGIC_DIR in .env, else the folder "ems business logic" or
 * "ems-business-logic" next to this repository.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
dotenv.config({ path: path.join(root, '.env'), quiet: true });

/** Every automation spec and the business-logic module it tests: logic/<menu>/<key>.md, with its code. */
export const SPEC_TO_LOGIC = {
  'tests/setup/01-programmes-branches.spec.ts': ['setup', 'programmes-branches', 'SU-01'],
  'tests/setup/02-subjects.spec.ts': ['setup', 'subjects', 'SU-02'],
  'tests/setup/03-students.spec.ts': ['setup', 'students', 'SU-03'],
  'tests/setup/04-non-letter-grade-classes.spec.ts': ['setup', 'non-letter-grades', 'SU-04'],
  'tests/setup/05-semester-grade-scheme.spec.ts': ['setup', 'semester-grades', 'SU-05'],
  'tests/setup/06-final-classification-scheme.spec.ts': ['setup', 'final-classification', 'SU-06'],
  'tests/setup/07-staff.spec.ts': ['setup', 'staff', 'SU-07'],
  'tests/setup/08-transfer-rejoin-handling.spec.ts': ['setup', 'transfer-rejoin', 'SU-09'],
  'tests/setup/09-exam-halls.spec.ts': ['setup', 'exam-halls', 'SU-10'],
  'tests/setup/10-holidays.spec.ts': ['setup', 'holidays', 'SU-11'],
  'tests/setup/11-institution-settings.spec.ts': ['setup', 'institution-settings', 'SU-12'],
  'tests/setup/12-exam-settings.spec.ts': ['setup', 'exam-settings', 'SU-13'],
  'tests/setup/13-result-publication.spec.ts': ['setup', 'result-publication', 'SU-14'],
  'tests/setup/14-internal-test-settings.spec.ts': ['setup', 'internal-test-settings', 'SU-15'],
  'tests/setup/15-user-privileges.spec.ts': ['setup', 'user-privileges', 'SU-16'],
  'tests/setup/16-entity-setting.spec.ts': ['setup', 'academic-masters', 'SU-17'],
  'tests/exam-preparation/01-nominal-roll.spec.ts': ['exam-preparation', 'nominal-roll', 'EP-01'],
  'tests/exam-preparation/02-exam-application-forms.spec.ts': ['exam-preparation', 'exam-application-forms', 'EP-03'],
  'tests/exam-preparation/03-question-paper-code-assignment.spec.ts': ['exam-preparation', 'qp-code-assignment', 'EP-04'],
  'tests/exam-preparation/04-question-paper-setting-receipts.spec.ts': ['exam-preparation', 'qp-setting-receipts', 'EP-05'],
  'tests/exam-preparation/05-examiner-appointments.spec.ts': ['exam-preparation', 'examiner-appointments', 'EP-06'],
  'tests/exam-preparation/06-exam-timetable.spec.ts': ['exam-preparation', 'exam-timetable', 'EP-07'],
  'tests/exam-preparation/07-internal-test-timetable.spec.ts': ['exam-preparation', 'internal-test-timetable', 'EP-08'],
  'tests/exam-preparation/08-seating-plans-reports.spec.ts': ['exam-preparation', 'seating-plans', 'EP-09'],
  'tests/exam-preparation/09-practical-exam-schedules.spec.ts': ['exam-preparation', 'practical-schedules', 'EP-10'],
  'tests/exam-preparation/10-duty-allotments-claims.spec.ts': ['exam-preparation', 'duty-allotments', 'EP-11'],
  'tests/exam-preparation/11-internal-test-attendance.spec.ts': ['exam-preparation', 'internal-test-attendance', 'EP-12'],
  'tests/exam-preparation/12-end-semester-attendance.spec.ts': ['exam-preparation', 'end-semester-attendance', 'EP-13'],
  'tests/exam-preparation/13-dummy-numbering.spec.ts': ['exam-preparation', 'dummy-numbering', 'EP-14'],
  'tests/exam-preparation/14-internal-marks-processing.spec.ts': ['exam-preparation', 'internal-marks-processing', 'EP-15'],
  'tests/exam-preparation/15-question-paper-template.spec.ts': ['exam-preparation', 'qp-template', 'EP-16'],
  'tests/results/01-theory-mark-entry.spec.ts': ['results', 'theory-mark-entry', 'RS-05'],
  'tests/results/02-practical-mark-entry.spec.ts': ['results', 'practical-mark-entry', 'RS-06'],
  'tests/results/03-final-mark-review.spec.ts': ['results', 'mark-entry', 'RS-04'],
  'tests/results/04-moderation.spec.ts': ['results', 'moderation', 'RS-01'],
  'tests/results/05-individual-mark-entry.spec.ts': ['results', 'individual-mark-entry', 'RS-02'],
  'tests/results/06-consolidated-grade-sheet.spec.ts': ['results', 'consolidated-grade-sheet', 'RS-03'],
  'tests/reports/01-student-strength-abstract.spec.ts': ['reports', 'student-strength-abstract', 'RP-01'],
};

/** Modules the automation exercises without a spec of their own (full flow, page objects only). */
export const FLOW_ONLY_LOGIC = [];

function logicDir() {
  const candidates = [process.env.EMS_BUSINESS_LOGIC_DIR, path.join(root, '..', 'ems business logic'), path.join(root, '..', 'ems-business-logic')].filter(Boolean);
  const found = candidates.find((d) => fs.existsSync(path.join(d, 'logic', 'README.md')));
  if (!found) {
    console.error(`The EMS business-logic app was not found. Looked in:\n  ${candidates.join('\n  ')}\nClone it next to this repository, or set EMS_BUSINESS_LOGIC_DIR in .env.`);
    process.exit(2);
  }
  return found;
}

const read = (dir, menu, key) => {
  const file = path.join(dir, 'logic', menu, `${key}.md`);
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
};

function counts(text) {
  const questions = (text.split(/^## Open questions for the owner\s*$/m)[1] ?? '').split(/^## /m)[0];
  return {
    confirmed: (text.match(/\[CONFIRMED[^\]]*\]/g) ?? []).length,
    draft: (text.match(/\[DRAFT\]/g) ?? []).length,
    questions: (questions.match(/^- (?!\(none)/gm) ?? []).length,
  };
}

const SHARED = { 'SH-CAL': 'academic-calendar', 'SH-REG': 'register-numbers', 'SH-GRD': 'grading-and-results', 'SH-ARR': 'arrears-and-supplementary', 'SH-MRK': 'mark-scales' };

function show(arg) {
  const dir = logicDir();
  const want = arg.replace(/\\/g, '/').replace(/^\.\//, '').toLowerCase();
  const all = [
    ...Object.entries(SPEC_TO_LOGIC).map(([spec, m]) => [...m, spec]),
    ...FLOW_ONLY_LOGIC,
    ...Object.entries(SHARED).map(([code, key]) => ['shared', key, code, '']),
  ];
  const hit =
    all.find(([, , , spec]) => spec !== '' && (spec.toLowerCase() === want || spec.toLowerCase().endsWith(want))) ??
    all.find(([, key, code]) => key === want || code.toLowerCase() === want);
  if (!hit) {
    console.error(`No module matches "${arg}". Give a spec path, a module key (staff) or a code (SU-07).`);
    process.exit(1);
  }
  const [menu, key, code] = hit;
  const text = read(dir, menu, key);
  if (text === null) {
    console.error(`${code} has no business logic yet: write logic/${menu}/${key}.md in ${dir} first (ask the owner).`);
    process.exit(1);
  }
  const c = counts(text);
  console.log(`=== ${code} · logic/${menu}/${key}.md · ${c.confirmed} CONFIRMED, ${c.draft} DRAFT, ${c.questions} open question(s) ===\n`);
  console.log(text);
  showAnswers(dir, code);
  // The shared rules this module refers to, so the whole picture is in one read.
  for (const [shared, sharedKey] of Object.entries(SHARED)) {
    if (menu !== 'shared' && text.includes(shared)) console.log(`\n=== referenced shared rules: ${shared} · logic/shared/${sharedKey}.md ===\n\n${read(dir, 'shared', sharedKey) ?? '(not written yet)'}`);
  }
}

/** What the client answered on the business-logic app's page "Questions for the college", for one module's open questions. */
function showAnswers(dir, code) {
  const file = path.join(dir, 'questions', 'answers.json');
  if (!fs.existsSync(file)) return;
  const given = Object.entries(JSON.parse(fs.readFileSync(file, 'utf8'))).filter(([id]) => id.startsWith(`${code}-Q`));
  if (given.length === 0) return;
  console.log(`\n=== the client's answers for ${code} (questions/answers.json; "npm run questions" there lists those not yet rules) ===\n`);
  for (const [id, a] of given) console.log(`${id} (${a.answeredOn}): ${[...a.choices, ...(a.other ? [`Other: ${a.other}`] : [])].join('; ') || '(no answer yet)'}${a.note ? ` · note: ${a.note}` : ''}`);
}

function check() {
  const dir = logicDir();
  let missing = 0;
  const rows = [];
  for (const [spec, [menu, key, code]] of Object.entries(SPEC_TO_LOGIC)) {
    if (!fs.existsSync(path.join(root, spec))) rows.push([code, spec, 'SPEC NOT FOUND', '', '', '']);
    const text = read(dir, menu, key);
    if (text === null) {
      missing++;
      rows.push([code, spec, `logic/${menu}/${key}.md MISSING`, '', '', '']);
      continue;
    }
    const c = counts(text);
    rows.push([code, spec.replace(/^tests\//, ''), `logic/${menu}/${key}.md`, c.confirmed, c.draft, c.questions]);
  }
  for (const [menu, key, code, where] of FLOW_ONLY_LOGIC) {
    const text = read(dir, menu, key);
    if (text === null) missing++;
    const c = text ? counts(text) : { confirmed: '', draft: '', questions: '' };
    rows.push([code, `${where} (full flow)`, text ? `logic/${menu}/${key}.md` : `logic/${menu}/${key}.md MISSING`, c.confirmed, c.draft, c.questions]);
  }
  const head = ['Code', 'Automation', 'Business logic', 'Confirmed', 'Draft', 'Open Qs'];
  const width = head.map((h, i) => Math.max(h.length, ...rows.map((r) => String(r[i]).length)));
  const line = (r) => r.map((v, i) => String(v).padEnd(width[i])).join('  ');
  console.log(`Business-logic app: ${dir}\n`);
  console.log(line(head));
  console.log(width.map((w) => '-'.repeat(w)).join('  '));
  rows.forEach((r) => console.log(line(r)));
  const totals = rows.reduce((t, r) => ({ confirmed: t.confirmed + (Number(r[3]) || 0), draft: t.draft + (Number(r[4]) || 0), questions: t.questions + (Number(r[5]) || 0) }), { confirmed: 0, draft: 0, questions: 0 });
  console.log(`\n${totals.confirmed} CONFIRMED and ${totals.draft} DRAFT rules behind the automation; ${totals.questions} open question(s) for the owner.`);
  if (missing > 0) {
    console.error(`${missing} automated module(s) have no business logic file.`);
    process.exit(1);
  }
}

const [command, ...rest] = process.argv.slice(2);
if (command === 'check') check();
else if (command === 'show' && rest[0]) show(rest.join(' '));
else {
  console.error('Usage: npm run logic -- <spec path | module key | code>   or   npm run logic:check');
  process.exit(1);
}
