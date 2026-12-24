import { HOLIDAYS, weekdayOf } from '../setup/holidays.data';
import { ExamCycleData, cycleOfSemester } from '../setup/exam-settings.data';
import { BATCH2022, BranchCode } from '../setup/programmes-branches.data';
import { StaffData, staffByCode } from '../setup/staff.data';
import { SubjectData } from '../setup/subjects.data';
import { SessionCode, TimetableEntry, timetableOf } from './exam-timetable.data';
import { expectedRoll, regularSubjects } from './nominal-roll.data';

/**
 * Practical Exam Schedules (EP-10): when, where and with whom each practical course sits its end-semester exam.
 *
 * The spec works in semester 7's cycle (END SEMESTER NOV/DEC 2025): it has a laboratory in each department and written
 * papers to clash with. The ECE laboratory (VLSI Laboratory) is used for the sittings that are saved, because the ECE
 * roll is untouched by the semester-7 transfer (Meena Kumari stays on the CSE roll): its four students hold the
 * consecutive register numbers 731222106001 to 004. The CSE laboratory is only the "other course" of the clash tests.
 *
 * Every sitting here is temporary (owner's choice 2026-12-24): each venue starts with PRACTICAL_TEMP_MARK, so a stray
 * left by an interrupted run is recognised and removed. Batch 2022's own practical sittings are not kept.
 */
export const PRACTICAL_SEMESTER = 7;
export const PRACTICAL_CYCLE: ExamCycleData = cycleOfSemester(PRACTICAL_SEMESTER);
export const PRACTICAL_BRANCH: BranchCode = 'ECE';

const branchName = (b: BranchCode): string => BATCH2022.branches[b === 'CSE' ? 0 : 1].name;
const labOf = (b: BranchCode): SubjectData => {
  const lab = regularSubjects(b, PRACTICAL_SEMESTER).find((s) => s.category === 'Practical');
  if (!lab) throw new Error(`${b} has no laboratory in semester ${PRACTICAL_SEMESTER}`);
  return lab;
};

/** The ECE laboratory of semester 7 (EC7003) and, for the clash tests, the CSE one (CS7004). */
export const PRACTICAL_COURSE: SubjectData = labOf(PRACTICAL_BRANCH);
export const OTHER_PRACTICAL_COURSE: SubjectData = labOf('CSE');

/** The ECE register numbers on semester 7's roll, in order: everyone registered for the laboratory. */
export const PRACTICAL_REGISTER_NOS: readonly string[] = expectedRoll(PRACTICAL_BRANCH, PRACTICAL_SEMESTER).map((l) => l.registerNo).sort();

const entryOf = (find: (e: TimetableEntry) => boolean, what: string): TimetableEntry => {
  const entry = timetableOf(PRACTICAL_BRANCH, PRACTICAL_SEMESTER).find(find);
  if (!entry) throw new Error(`No ${what} in the ECE semester-${PRACTICAL_SEMESTER} timetable`);
  return entry;
};

/** The laboratory's day: the working day after the department's last written paper (the published timetable's slot). */
export const PRACTICAL_DATE = entryOf((e) => e.subject.code === PRACTICAL_COURSE.code, 'laboratory').examDate;
/** The first written paper of the ECE students, forenoon: a practical may never sit in that session (EP-10-R5). */
export const WRITTEN_PAPER: TimetableEntry = entryOf((e) => e.written && !e.arrear, 'written paper');

const addDays = (iso: string, days: number): string => new Date(new Date(`${iso}T00:00:00Z`).getTime() + days * 86_400_000).toISOString().slice(0, 10);
const nextSunday = (iso: string): string => {
  let d = addDays(iso, 1);
  while (weekdayOf(d) !== 'Sunday') d = addDays(d, 1);
  return d;
};

const nextWeekday = (iso: string): string => {
  let d = addDays(iso, 1);
  while (['Saturday', 'Sunday'].includes(weekdayOf(d))) d = addDays(d, 1);
  return d;
};

/** The Sunday after the laboratory's day, inside the exam period. */
export const PRACTICAL_SUNDAY = nextSunday(PRACTICAL_DATE);
/**
 * A full-day holiday of the Holidays data that falls on a weekday (Gandhi Jayanthi, a Friday). The data set keeps the
 * holidays of 2026 only, so it lies outside semester 7's exam period; the rule (EP-10-R5) holds for any date.
 */
export const PRACTICAL_HOLIDAY = (() => {
  const h = HOLIDAYS.find((x) => x.fullDay && !['Saturday', 'Sunday'].includes(weekdayOf(x.date)));
  if (!h) throw new Error('The Holidays data has no full-day holiday on a weekday');
  return h;
})();

export const PRACTICAL_HOURS: Record<SessionCode, { from: string; to: string }> = {
  FORENOON: { from: '09:30', to: '12:30' },
  AFTERNOON: { from: '13:30', to: '16:30' },
};

/** ECE's internal examiner (a "Practical UG" preference), CSE's, and the external examiner. */
export const PRACTICAL_INTERNAL: StaffData = staffByCode('STF004');
export const OTHER_PRACTICAL_INTERNAL: StaffData = staffByCode('STF002');
export const PRACTICAL_EXTERNAL: StaffData = staffByCode('EXT001');

export interface PracticalSittingData {
  subject: SubjectData;
  /** The department (programme / branch) name, as the dialog's Department list shows it. */
  branch: string;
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
  /** What the screen works out: the size of a numeric register number range. */
  strength: number;
}

/** Every temporary sitting's venue starts with this, so strays can be found and removed. */
export const PRACTICAL_TEMP_MARK = 'E2E TMP Lab';
export const PRACTICAL_VENUES = {
  north: `${PRACTICAL_TEMP_MARK} North`,
  south: `${PRACTICAL_TEMP_MARK} South`,
  west: `${PRACTICAL_TEMP_MARK} West`,
} as const;

const rangeSize = (from: string, to: string): number => Number(to) - Number(from) + 1;
const first = PRACTICAL_REGISTER_NOS[0] ?? '';
const last = PRACTICAL_REGISTER_NOS[PRACTICAL_REGISTER_NOS.length - 1] ?? '';

/** The ECE laboratory for the whole class on its day, forenoon, both examiners. */
function sitting(over: Partial<PracticalSittingData> = {}): PracticalSittingData {
  const s: PracticalSittingData = {
    subject: PRACTICAL_COURSE,
    branch: branchName(PRACTICAL_BRANCH),
    batchYear: BATCH2022.year,
    section: '',
    examDate: PRACTICAL_DATE,
    session: 'FORENOON',
    fromTime: PRACTICAL_HOURS.FORENOON.from,
    toTime: PRACTICAL_HOURS.FORENOON.to,
    venue: PRACTICAL_VENUES.north,
    regFrom: first,
    regTo: last,
    internal: PRACTICAL_INTERNAL,
    external: PRACTICAL_EXTERNAL,
    strength: 0,
    ...over,
  };
  return { ...s, strength: rangeSize(s.regFrom, s.regTo) };
}

const afternoon = { session: 'AFTERNOON', fromTime: PRACTICAL_HOURS.AFTERNOON.from, toTime: PRACTICAL_HOURS.AFTERNOON.to } as const;

/** The add, edit and remove test: the whole class, then moved to the afternoon and another lab. */
export const TEMP_SITTING: PracticalSittingData = sitting();
export const TEMP_SITTING_EDITED: PracticalSittingData = sitting({ ...afternoon, venue: PRACTICAL_VENUES.west });

/** A lab too small for the class: two sittings split by register number, the second in the afternoon (EP-10-R1). */
const half = Math.ceil(PRACTICAL_REGISTER_NOS.length / 2);
export const SPLIT_SITTINGS: readonly [PracticalSittingData, PracticalSittingData] = [
  sitting({ regFrom: first, regTo: PRACTICAL_REGISTER_NOS[half - 1] ?? '' }),
  // Its own lab, so each half has a line of its own to find (the list is searched by venue).
  sitting({ ...afternoon, venue: PRACTICAL_VENUES.west, regFrom: PRACTICAL_REGISTER_NOS[half] ?? '', regTo: last }),
];
/** A third sitting, another day and lab, that takes one student from each half: they would sit twice. */
export const OVERLAPPING_SITTING: PracticalSittingData = sitting({
  examDate: nextWeekday(PRACTICAL_DATE),
  venue: PRACTICAL_VENUES.south,
  regFrom: PRACTICAL_REGISTER_NOS[half - 1] ?? '',
  regTo: PRACTICAL_REGISTER_NOS[half] ?? '',
  internal: null,
  external: null,
});

/** The CSE laboratory in the same slot as TEMP_SITTING (EP-10-R3). */
const cseSitting = (over: Partial<PracticalSittingData>): PracticalSittingData => ({
  ...TEMP_SITTING,
  subject: OTHER_PRACTICAL_COURSE,
  branch: branchName('CSE'),
  regFrom: '',
  regTo: '',
  internal: OTHER_PRACTICAL_INTERNAL,
  external: null,
  ...over,
});
/** Its own lab, but the external examiner is already with the ECE sitting. */
export const EXAMINER_BUSY_SITTING = cseSitting({ venue: PRACTICAL_VENUES.south, external: PRACTICAL_EXTERNAL });
/** Its own examiner, but the ECE sitting's lab (typed in other letter case: the same room). */
export const VENUE_BUSY_SITTING = cseSitting({ venue: PRACTICAL_VENUES.north.toUpperCase() });

/** EP-10-R4: ends before it starts; the range typed backwards. */
export const ENDS_BEFORE_START_SITTING = sitting({ fromTime: PRACTICAL_HOURS.FORENOON.to, toTime: PRACTICAL_HOURS.FORENOON.from });
export const REVERSED_RANGE_SITTING = sitting({ regFrom: last, regTo: first });

/** EP-10-R5: a Sunday, a holiday, and the session of a written paper of the same students. */
export const SUNDAY_SITTING = sitting({ examDate: PRACTICAL_SUNDAY });
export const HOLIDAY_SITTING = sitting({ examDate: PRACTICAL_HOLIDAY.date });
export const WRITTEN_SESSION_SITTING = sitting({ examDate: WRITTEN_PAPER.examDate, session: WRITTEN_PAPER.session });

/** FN / AN, as the list and the server's messages show a session. */
export const PRACTICAL_SESSION_LABEL: Record<SessionCode, string> = { FORENOON: 'FN', AFTERNOON: 'AN' };

/** The screen's own wording. */
export const PRACTICAL_TEXT = {
  removePrompt: 'Remove this sitting?',
  serverRefusal: 'That could not be done.',
  chooseCourse: 'Choose the course',
  chooseDate: 'Choose the date of the practical exam',
  endsBeforeStart: 'The session must end after it starts',
  reversedRange: 'The last register number cannot come before the first',
  sameExaminer: 'The internal and external examiners must be different people',
  overlap: 'Another sitting of this course already covers some of these students. Change the section or the register number range.',
  /** Server's message for a venue already used in the slot (it repeats the venue as typed). */
  venueBusy: (venue: string, other: PracticalSittingData) => `${venue} is already used for ${other.subject.code} on ${other.examDate} (${PRACTICAL_SESSION_LABEL[other.session]}).`,
  examinerBusy: (other: PracticalSittingData) => `An examiner you chose is already on duty for ${other.subject.code} on ${other.examDate} (${PRACTICAL_SESSION_LABEL[other.session]}).`,
} as const;

/** The list's columns, in order. */
export const PRACTICAL_COLUMNS = ['S.No', 'Batch', 'Department', 'Code', 'Course name', 'Section', 'Date', 'Session', 'From', 'To', 'Reg. from', 'Reg. to', 'Internal', 'External', 'Venue', 'Strength'] as const;

/** The cells of a sitting's line that come from the data (S.No follows the filters; Department from the subject master). */
export const practicalCells = (s: PracticalSittingData): Partial<Record<(typeof PRACTICAL_COLUMNS)[number], string>> => ({
  Batch: String(s.batchYear),
  Code: s.subject.code,
  'Course name': s.subject.name,
  Section: s.section,
  Date: s.examDate.split('-').reverse().join('-'),
  Session: PRACTICAL_SESSION_LABEL[s.session],
  From: s.fromTime,
  To: s.toTime,
  'Reg. from': s.regFrom,
  'Reg. to': s.regTo,
  Internal: s.internal?.name ?? '',
  External: s.external?.name ?? '',
  Venue: s.venue,
  Strength: String(s.strength),
});

/** Why the spec skips itself when semester 7's practical cannot be scheduled yet. */
export const PRACTICAL_GATE_REASON = `semester ${PRACTICAL_SEMESTER}'s cycle or its nominal roll (with ${PRACTICAL_COURSE.code}) is not there yet`;
