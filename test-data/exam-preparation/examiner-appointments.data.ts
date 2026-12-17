import { cycleOfSemester } from '../setup/exam-settings.data';
import { HOLIDAYS } from '../setup/holidays.data';
import { BranchCode } from '../setup/programmes-branches.data';
import { StaffData, staffByCode } from '../setup/staff.data';
import { SubjectData } from '../setup/subjects.data';
import { SESSION_LABEL, SessionCode, examStartDate, shortDate, timetableOfSemester } from './exam-timetable.data';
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

/** The subjects of a semester's cycle with the students registered for each (from the Q.P. code lines: "registered / eligible"). */
export function examinerSubjectsOfSemester(semester: number): { subject: SubjectData; registered: number }[] {
  const out = new Map<string, { subject: SubjectData; registered: number }>();
  for (const l of expectedQpLines(semester)) {
    const registered = Number(l.units.split(' / ')[0]);
    const found = out.get(l.subject.code);
    if (found) found.registered += registered;
    else out.set(l.subject.code, { subject: l.subject, registered });
  }
  return [...out.values()];
}

/** Every appointment of a semester's cycle, one per subject, in the order the screen lists the subjects. */
export function appointmentsOfSemester(semester: number): AppointmentData[] {
  const tag = cycleTag(cycleOfSemester(semester));
  const letterDate = addDays(examStartDate(semester), -14);
  const timetable = timetableOfSemester(semester);
  return examinerSubjectsOfSemester(semester).map(({ subject, registered }) => {
    const { examiner, mode } = examinerFor(subject);
    // An arrear paper not in this data set's timetable is valued with the semester's first papers.
    const entry = timetable.find((e) => e.subject.code === subject.code);
    const written = entry?.examDate ?? examStartDate(semester);
    const dates: ValuationDateData[] =
      subject.category === 'Theory' ? [{ date: workingDaysAfter(written, 3), session: 'FORENOON' }] : [{ date: written, session: entry?.session ?? 'FORENOON' }];
    return { subject, branch: subject.branch, examiner, mode, refNo: `COE/VAL/${tag}/${subject.code}`, letterDate, dates, scripts: registered };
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
