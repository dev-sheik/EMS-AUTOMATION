import { BATCH2022, BranchCode } from '../setup/programmes-branches.data';
import { StaffData, staffByCode } from '../setup/staff.data';
import { SubjectData } from '../setup/subjects.data';
import { SessionCode, timetableOf } from './exam-timetable.data';
import { expectedRoll } from './nominal-roll.data';

/**
 * Practical Exam Schedules (EP-10): when, where and with whom each practical course (laboratories, the mini project and
 * the project work) sits its end-semester exam.
 *
 * The dates come from the published exam timetable (practicals are set by hand there, in the forenoon), so each
 * sitting is on its timetable date and session. Each department sits its laboratory in its own laboratory with its
 * own internal examiner; the whole batch of the department (blank section = every section, register numbers first to
 * last) sits together, so the strength is the department's roll. The one external examiner (Dr. N. Lakshmi) is with
 * one sitting per session: the CSE sitting when both departments sit at once (an examiner cannot be in two sittings of
 * a session; the app refuses it), otherwise whichever department sits.
 */
export interface PracticalSittingData {
  subject: SubjectData;
  branch: BranchCode;
  batchYear: number;
  /** Blank means every section. */
  section: string;
  /** yyyy-mm-dd */
  examDate: string;
  session: SessionCode;
  fromTime: string;
  toTime: string;
  venue: string;
  regFrom: string;
  regTo: string;
  internal: StaffData | null;
  external: StaffData | null;
  strength: number;
}

/** A forenoon practical runs three hours. */
export const PRACTICAL_HOURS: Record<SessionCode, { from: string; to: string }> = {
  FORENOON: { from: '09:30', to: '12:30' },
  AFTERNOON: { from: '13:30', to: '16:30' },
};

/** Where each department sits its laboratories and its project viva voce. */
export const PRACTICAL_VENUE: Record<BranchCode, { lab: string; project: string }> = {
  CSE: { lab: 'Computer Laboratory 1, CSE Block', project: 'Project Laboratory, CSE Block' },
  ECE: { lab: 'Electronics Laboratory, ECE Block', project: 'Project Laboratory, ECE Block' },
};

/** The internal examiner of each department's practicals: staff with the "Practical UG" preference. */
export const PRACTICAL_INTERNAL: Record<BranchCode, StaffData> = { CSE: staffByCode('STF002'), ECE: staffByCode('STF004') };
export const PRACTICAL_EXTERNAL: StaffData = staffByCode('EXT001');

/** The sittings of a semester, in the order the screen lists them (date, session, then the order they were added). */
export function practicalSittings(semester: number): PracticalSittingData[] {
  const sittings: PracticalSittingData[] = [];
  for (const branch of ['CSE', 'ECE'] as const) {
    const roll = expectedRoll(branch, semester).map((l) => l.registerNo).sort();
    for (const e of timetableOf(branch, semester).filter((x) => !x.written)) {
      const hours = PRACTICAL_HOURS[e.session];
      sittings.push({
        subject: e.subject,
        branch,
        batchYear: BATCH2022.year,
        section: '',
        examDate: e.examDate,
        session: e.session,
        fromTime: hours.from,
        toTime: hours.to,
        venue: e.subject.category === 'Practical' ? PRACTICAL_VENUE[branch].lab : PRACTICAL_VENUE[branch].project,
        regFrom: roll[0] ?? '',
        regTo: roll[roll.length - 1] ?? '',
        internal: PRACTICAL_INTERNAL[branch],
        external: null,
        strength: roll.length,
      });
    }
  }
  sittings.sort((a, b) => a.examDate.localeCompare(b.examDate) || a.session.localeCompare(b.session) || a.branch.localeCompare(b.branch));
  // The external examiner goes to the first sitting of each session (CSE comes first when both sit).
  const slotsWithExternal = new Set<string>();
  for (const s of sittings) {
    const slot = `${s.examDate}|${s.session}`;
    if (!slotsWithExternal.has(slot)) {
      s.external = PRACTICAL_EXTERNAL;
      slotsWithExternal.add(slot);
    }
  }
  return sittings;
}

/** dd-mm-yyyy, as the list shows a date. */
export const dmy = (date: string): string => date.split('-').reverse().join('-');

/** The cells of a sitting's line: S.No is left out (it follows the filters). */
export const sittingCells = (s: PracticalSittingData): Record<string, string> => ({
  Batch: String(s.batchYear),
  Code: s.subject.code,
  'Course name': s.subject.name,
  Section: s.section,
  Date: dmy(s.examDate),
  Session: s.session === 'FORENOON' ? 'FN' : 'AN',
  From: s.fromTime,
  To: s.toTime,
  'Reg. from': s.regFrom,
  'Reg. to': s.regTo,
  Internal: s.internal?.name ?? '',
  External: s.external?.name ?? '',
  Venue: s.venue,
  Strength: String(s.strength),
});

/**
 * A throw-away sitting for the add, edit and remove test: the first practical of the semester again, in the afternoon,
 * for register numbers 901 to 905 of the department, which nobody holds. The range lies after the real sitting's, so
 * the app does not count it as a second sitting of the same students; numeric register numbers make the strength the
 * size of the range (5) as soon as both ends are typed.
 */
export function temporarySitting(semester: number): PracticalSittingData {
  const [first] = practicalSittings(semester);
  if (!first) throw new Error(`Semester ${semester} has no practical to make a temporary sitting of`);
  return {
    ...first,
    session: 'AFTERNOON',
    fromTime: PRACTICAL_HOURS.AFTERNOON.from,
    toTime: PRACTICAL_HOURS.AFTERNOON.to,
    venue: 'Temporary Practical Hall E2E',
    regFrom: `${first.regFrom.slice(0, -3)}901`,
    regTo: `${first.regFrom.slice(0, -3)}905`,
    internal: null,
    external: null,
    strength: 5,
  };
}

/** The venue the temporary sitting is changed to by the edit. */
export const TEMPORARY_SITTING_NEW_VENUE = 'Temporary Practical Hall E2E (moved)';
