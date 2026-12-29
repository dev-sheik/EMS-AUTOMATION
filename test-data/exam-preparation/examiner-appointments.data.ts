import { remember } from '../remember';
import { batchesInExam } from '../setup/batches.data';
import { ExamCycleData, cycleOfSemester } from '../setup/exam-settings.data';
import { HOLIDAYS } from '../setup/holidays.data';
import { INSTITUTION_SETTINGS } from '../setup/institution.data';
import { BranchCode } from '../setup/programmes-branches.data';
import { StaffData, staffByCode } from '../setup/staff.data';
import { SubjectData } from '../setup/subjects.data';
import { SESSION_LABEL, SessionCode, TimetableEntry, examStartDate, shortDate, timetableOfSemester } from './exam-timetable.data';
import { expectedQpLines } from './qp-codes.data';
import { cycleTag } from './qp-setting.data';

/**
 * Examiner Appointments (EP-06): who values the answer scripts of each subject of an exam cycle, on which dates, under
 * which reference number. How batch 2022's college appoints them, every semester:
 *  - CSE theory papers are valued by Dr. A. Ramesh Kumar (internal, "Valuation UG");
 *  - ECE theory papers by Dr. N. Lakshmi, the external examiner from the Board of Studies ("Valuation UG");
 *  - laboratories by the department's practical examiner ("Practical UG"): Mrs. S. Kavitha for CSE, Mr. T. Venkatesh
 *    for ECE, on the day of the practical, in its session;
 *  - project work and mini projects by Dr. N. Lakshmi as the external viva voce examiner, on the day of the viva;
 *  - a theory paper's scripts are valued on the third working day after it is written, forenoon;
 *  - every appointment covers all the scripts (every student registered) and the letters go out two weeks before the
 *    exams start.
 * Reference numbers are typed, COE/VAL/<exam>/<subject>, so a re-run checks the same ones (the app's own running number
 * would depend on the order things were saved in).
 *
 * The screen has one line per batch's subject, so a paper that seniors write as an arrear with the juniors has two lines
 * under one code, and each gets its appointment: the same examiner on the same day, for that batch's scripts. The arrear's
 * reference number ends with the batch (COE/VAL/<exam>/<subject>-2022), as a number may be used only once in a cycle.
 * With several batches in an exam an examiner may be wanted for two papers at once; the later one then takes the
 * examiner's next free session.
 */

export type ExaminerModeLabel = 'Theory' | 'Practical' | 'Theory and practical';
/** The values behind the "Valuation of" options. */
export const EXAMINER_MODE_VALUE: Record<ExaminerModeLabel, string> = { Theory: 'THEORY', Practical: 'PRACTICAL', 'Theory and practical': 'COMBINED' };

export interface ValuationDateData {
  /** yyyy-mm-dd */
  date: string;
  session: SessionCode;
}

export interface AppointmentData {
  subject: SubjectData;
  /** The batch whose scripts they are. */
  batch: number;
  branch: BranchCode;
  examiner: StaffData;
  mode: ExaminerModeLabel;
  refNo: string;
  /** yyyy-mm-dd */
  letterDate: string;
  dates: ValuationDateData[];
  /** Scripts given to this examiner. */
  scripts: number;
}

const addDays = (date: string, days: number) => new Date(new Date(`${date}T00:00:00Z`).getTime() + days * 86_400_000).toISOString().slice(0, 10);
const fullDayHolidays = new Set(HOLIDAYS.filter((h) => h.fullDay).map((h) => h.date));
const isWorkingDay = (date: string) => {
  const day = new Date(`${date}T00:00:00Z`).getUTCDay();
  return day !== 0 && day !== 6 && !fullDayHolidays.has(date);
};
const workingDaysAfter = (date: string, n: number) => {
  let d = date;
  for (let left = n; left > 0; ) {
    d = addDays(d, 1);
    if (isWorkingDay(d)) left -= 1;
  }
  return d;
};

/** The subject's mode as the Subjects list shows it: Practical for laboratories, Theory for everything else (the app shows project work as Theory too). */
export const subjectModeLabel = (subject: Pick<SubjectData, 'category'>): string => (subject.category === 'Practical' ? 'Practical' : 'Theory');

/** Whom the college appoints for a subject, and for what. */
export function examinerFor(subject: SubjectData): { examiner: StaffData; mode: ExaminerModeLabel } {
  if (subject.category === 'Practical') return { examiner: staffByCode(subject.branch === 'CSE' ? 'STF002' : 'STF004'), mode: 'Practical' };
  if (subject.category === 'Project / viva voce') return { examiner: staffByCode('EXT001'), mode: 'Practical' };
  return { examiner: staffByCode(subject.branch === 'CSE' ? 'STF001' : 'EXT001'), mode: 'Theory' };
}

/** One line of the screen: a batch's subject with the students registered for it. */
export interface ExaminerSubject {
  subject: SubjectData;
  batch: number;
  registered: number;
  /** Another batch writes the same paper in the cycle, so the list has a second line with this code. */
  shared: boolean;
  arrear: boolean;
}

/** The subjects of an exam's cycle with the students registered for each (from the Q.P. code lines: "registered / eligible"). */
export function examinerSubjectsOfSemester(exam: number): ExaminerSubject[] {
  const lines = expectedQpLines(exam);
  return lines.map((l) => ({
    subject: l.subject,
    batch: l.batchYear,
    registered: Number(l.units.split(' / ')[0]),
    shared: lines.some((o) => o !== l && o.subject.code === l.subject.code),
    arrear: l.arrear,
  }));
}

/**
 * Gives every paper a session its examiner is free in: the wanted one, else the afternoon, else the next working day. A
 * practical also has to suit the class, which cannot be at another of its papers then. Two batches' scripts of one paper
 * are valued together. An exam of one batch only keeps the sessions as wanted (databases conducted earlier hold them).
 */
function sessionFinder(exam: number, timetable: readonly TimetableEntry[]): (paper: { subject: SubjectData; batch: number; examiner: StaffData }, wanted: ValuationDateData) => ValuationDateData {
  if (batchesInExam(exam).length === 1) return (_paper, wanted) => wanted;
  const given = new Map<string, ValuationDateData>();
  const engaged = new Set<string>();
  const inClass = (e: Pick<TimetableEntry, 'subject' | 'batch'>, o: { subject: SubjectData; batch: number }) => e.subject.branch === o.subject.branch && e.batch === o.batch && e.subject.code !== o.subject.code;
  return (paper, wanted) => {
    const known = given.get(paper.subject.code);
    if (known) return known;
    const free = (slot: ValuationDateData) =>
      !engaged.has(`${paper.examiner.code} ${slot.date} ${slot.session}`) &&
      (paper.subject.category === 'Theory' || !timetable.some((e) => inClass(e, paper) && e.examDate === slot.date && e.session === slot.session));
    let slot = wanted;
    while (!free(slot)) slot = slot.session === 'FORENOON' ? { ...slot, session: 'AFTERNOON' } : { date: workingDaysAfter(slot.date, 1), session: 'FORENOON' };
    engaged.add(`${paper.examiner.code} ${slot.date} ${slot.session}`);
    given.set(paper.subject.code, slot);
    return slot;
  };
}

/** Every appointment of an exam's cycle, one per batch's subject. */
export const appointmentsOfSemester = (semester: number): AppointmentData[] => remember(appointments, String(semester), () => appointmentsIn(semester));
const appointments = new Map<string, AppointmentData[]>();

function appointmentsIn(semester: number): AppointmentData[] {
  const tag = cycleTag(cycleOfSemester(semester));
  const letterDate = addDays(examStartDate(semester), -14);
  const timetable = timetableOfSemester(semester);
  const sessionFor = sessionFinder(semester, timetable);
  return examinerSubjectsOfSemester(semester).map(({ subject, batch, registered, shared, arrear }) => {
    const { examiner, mode } = examinerFor(subject);
    // An arrear paper not in this data set's timetable is valued with the semester's first papers.
    const entry = timetable.find((e) => e.subject.code === subject.code);
    const written = entry?.examDate ?? examStartDate(semester);
    const wanted: ValuationDateData =
      subject.category === 'Theory' ? { date: workingDaysAfter(written, 3), session: 'FORENOON' } : { date: written, session: entry?.session ?? 'FORENOON' };
    const dates = [sessionFor({ subject, batch, examiner }, wanted)];
    const refNo = `COE/VAL/${tag}/${subject.code}${shared && arrear ? `-${batch}` : ''}`;
    return { subject, batch, branch: subject.branch, examiner, mode, refNo, letterDate, dates, scripts: registered };
  });
}

/**
 * The throw-away appointment of the add / edit / delete test: a second examiner (Dr. P. Murugesan, "Valuation UG") for
 * the semester's first theory paper, sharing its scripts. Deleted again by the test.
 */
export function temporaryAppointment(semester: number): AppointmentData {
  const first = appointmentsOfSemester(semester).find((a) => a.subject.category === 'Theory') as AppointmentData;
  return {
    ...first,
    examiner: staffByCode('STF003'),
    refNo: `COE/VAL/${cycleTag(cycleOfSemester(semester))}/TMP`,
    scripts: Math.ceil(first.scripts / 2),
  };
}

/** The edit of the temporary appointment: a second valuation session, the afternoon of the same day. */
export const extraSession = (a: AppointmentData): ValuationDateData => ({ date: (a.dates[0] as ValuationDateData).date, session: 'AFTERNOON' });

/** Valuation dates as the list and the card show them: "24-11-2022 FN, 24-11-2022 AN". */
export const valuationText = (dates: readonly ValuationDateData[]): string => dates.map((d) => `${shortDate(d.date)} ${SESSION_LABEL[d.session]}`).join(', ');

/** The appointment's details line on its card. */
export const appointmentLine = (a: Pick<AppointmentData, 'mode' | 'dates' | 'scripts'>): string => `${a.mode} · valuation ${valuationText(a.dates)} · ${a.scripts} students`;

/** The phone number the list shows (users with Full access): the preferred one, else the other. */
export const contactOf = (s: StaffData): string => (s.preferredContact === 'Residential' ? s.residentialPhone || s.collegePhone : s.collegePhone || s.residentialPhone);

/** An examiner as the "Examiner" list names them, e.g. "Dr. N. Lakshmi [External], Professor and Head (Board of Studies, Anna University) · Valuation UG/PG". */
export function examinerOptionLabel(s: StaffData): string {
  const ug = s.preferences.includes('Valuation UG');
  const pg = s.preferences.includes('Valuation PG');
  const valuation = ug || pg ? ` · Valuation ${[ug && 'UG', pg && 'PG'].filter(Boolean).join('/')}` : '';
  return `${s.name}${s.category === 'External' ? ' [External]' : ''}, ${s.designation} (${s.department ?? s.board ?? ''})${valuation}`;
}

/** The app's refusals, word for word (packages/shared/src/examiner-appointments.ts and the server's service). */
export const EXAMINER_REFUSALS = {
  noExaminer: 'Choose the examiner',
  dateBeforeLetter: 'A valuation date cannot be before the letter date',
  sameDateTwice: 'The same date and session is entered twice',
  noScripts: 'Scripts must be at least 1',
  duplicateExaminer: 'This examiner is already appointed for this subject.',
  duplicateRef: 'That reference number is already used in this cycle.',
} as const;

/* ---------- the module's own spec (tests/exam-preparation/05-examiner-appointments.spec.ts) ---------- */

/** The semester whose cycle the spec works in (its appointments are the plan's, only verified). */
export const SPEC_SEMESTER = 1;

/** How many valuation dates one appointment can have (EP-06-R3): the form shows exactly this many rows. */
export const MAX_VALUATION_DATES = 5;

/** The prompt the Delete button asks before removing an appointment. */
export const removePrompt = (examiner: Pick<StaffData, 'name'>, subject: Pick<SubjectData, 'code'>): string =>
  `Remove ${examiner.name} as examiner for ${subject.code}?`;

/** The short name every reference number starts with (Institution Settings, "Short name of the institution"). */
export const REF_INSTITUTION: string = (() => {
  const details = INSTITUTION_SETTINGS.find((g) => g.group === 'Institution details');
  return String(details?.values['Short name of the institution'] ?? '');
})();

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** The mode part of a reference number (EP-06-R5). */
export const REF_MODE_CODE: Record<ExaminerModeLabel, string> = { Theory: 'THRY', Practical: 'PRAC', 'Theory and practical': 'THPR' };

/**
 * The reference number the screen proposes (EP-06-R5): <INST>/COE/<board>/<THRY|PRAC|THPR>/<year>/<nnn>, with SUPPL/
 * before the year in a supplementary cycle. The board's short form depends on the subject's board, so any code is
 * accepted there; the running number is three digits.
 */
export function refPattern(cycle: Pick<ExamCycleData, 'year' | 'term'>, mode: ExaminerModeLabel): RegExp {
  const term = `${cycle.term === 'Supplementary' ? 'SUPPL/' : ''}${cycle.year}`;
  return new RegExp(`^${escapeRe(REF_INSTITUTION)}/COE/[A-Z0-9]+/${REF_MODE_CODE[mode]}/${escapeRe(term)}/(\\d{3})$`);
}

/** The same reference number with the next running number: the one the screen must propose after it is used. */
export const nextRef = (ref: string): string => {
  const at = ref.lastIndexOf('/');
  return `${ref.slice(0, at)}/${String(Number(ref.slice(at + 1)) + 1).padStart(3, '0')}`;
};

/** The plan's appointment for the subject the temporary appointment shares (its examiner, reference number, scripts). */
export const planAppointmentOf = (semester: number): AppointmentData => {
  const tmp = temporaryAppointment(semester);
  return appointmentsOfSemester(semester).find((a) => a.subject.code === tmp.subject.code) as AppointmentData;
};

/**
 * The temporary appointment after its edit: a valuation on the letter's own day (allowed, EP-06-R3) is added before
 * the first, and a second session on the first valuation day; listed in date and session order, as the app keeps them.
 */
export function temporaryEdited(semester: number): AppointmentData {
  const a = temporaryAppointment(semester);
  const first = a.dates[0] as ValuationDateData;
  return { ...a, scripts: Math.max(1, a.scripts - 1), dates: [{ date: a.letterDate, session: 'FORENOON' }, first, extraSession(a)] };
}

/** One day before a yyyy-mm-dd date. */
export const dayBefore = (date: string): string => addDays(date, -1);

/** The refused attempts, each a variant of the temporary appointment (nothing of them may be saved). */
export function refusedAppointments(semester: number): {
  /** A valuation date the day before the letter date (EP-06-R3). */
  beforeLetter: AppointmentData;
  /** The same date and session twice (EP-06-R3). */
  sameDateTwice: AppointmentData;
  /** The reference number of the plan's appointment of the same subject (EP-06-R5). */
  usedRef: AppointmentData;
  /** The plan's examiner of the subject a second time, under a fresh reference number (EP-06-R8). */
  sameExaminer: AppointmentData;
} {
  const a = temporaryAppointment(semester);
  const plan = planAppointmentOf(semester);
  const first = a.dates[0] as ValuationDateData;
  return {
    beforeLetter: { ...a, dates: [{ date: dayBefore(a.letterDate), session: 'FORENOON' }] },
    sameDateTwice: { ...a, dates: [first, { ...first }] },
    usedRef: { ...a, refNo: plan.refNo },
    sameExaminer: { ...plan, refNo: `COE/VAL/${cycleTag(cycleOfSemester(semester))}/DUP`, scripts: a.scripts },
  };
}
