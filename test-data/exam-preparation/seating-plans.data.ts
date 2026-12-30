import { CLASS_SIZE } from '../../config';
import { byNumber, remember } from '../remember';
import { EXAM_HALLS, HallData, expectedSeatGrid, seatNumberAt } from '../setup/exam-halls.data';
import { BATCH2022, BranchCode } from '../setup/programmes-branches.data';
import { StudentData, expectedRegisterNo } from '../setup/students.data';
import { writersOf } from './end-semester-attendance.data';
import { SessionCode, TimetableEntry, timetableOfSemester } from './exam-timetable.data';

/**
 * Seating Plans and Reports (EP-09): where every student sits in each session of a semester's end-semester exam.
 *
 * The app works the plan out on the screen from the halls chosen, the pattern and the paper order, and stores it on
 * Save. The plan of the data set follows the same rules for every written session, so each run gives the same seats:
 *  - as many halls as the session needs, in the order of the hall list, starting with Hall A102 (horizontal, curved
 *    numbering, two damaged seats): fourteen when two years of 200 students write, one for a few arrears. With only the named
 *    students (CLASS_SIZE 0) Hall A102 alone holds everyone;
 *  - pattern "A,B → A,B": the first paper (CSE, its Q.P. code sorts first) on the first seat of every bench, the second
 *    paper on the second, so no two neighbours write the same paper; when one runs out the next paper takes its place;
 *  - seed None (each paper's students in register number order) and halls filled as selected.
 * Sessions with a written paper are seated; days with practicals only are held in the laboratories (Practical Exam
 * Schedules), so they get no seating plan. The expected seats are worked out below with the app's own rules
 * (generateSeating in packages/shared/src/seating.ts).
 */
export type SeatingPatternCode = 'FIT' | 'AB_AB' | 'BA_BA' | 'AA_BB';
export type SeatingArrangementCode = 'NONE' | 'BRANCH' | 'SECTION' | 'GENDER';
export type HallFillOrderCode = 'AS_SELECTED' | 'NAME' | 'CAPACITY';

/** The labels the screen shows beside the pattern and seed tick boxes, and in the Hall order list. */
export const PATTERN_LABEL: Record<SeatingPatternCode, string> = { FIT: 'FIT', AB_AB: 'A,B → A,B', BA_BA: 'B,A → B,A', AA_BB: 'A,A → B,B' };
export const ARRANGEMENT_LABEL: Record<SeatingArrangementCode, string> = { NONE: 'None', BRANCH: 'Branch', SECTION: 'Section', GENDER: 'Gender' };
/** Mixing the students of a paper: not at all, inside the hall they were given, or over all the halls. */
export type SeatingShuffleCode = 'NONE' | 'HALL' | 'ALL';
export const SHUFFLE_LABEL: Record<SeatingShuffleCode, string> = { NONE: 'None', HALL: 'Within each hall', ALL: 'Across all halls' };
export const HALL_ORDER_LABEL: Record<HallFillOrderCode, string> = { AS_SELECTED: 'As selected', NAME: 'By name', CAPACITY: 'By capacity' };

export interface SeatingPlanSettings {
  pattern: SeatingPatternCode;
  arrangement: SeatingArrangementCode;
  hallOrder: HallFillOrderCode;
  /** Hall names, in the order they were moved into the plan. */
  halls: readonly string[];
}

export const SEATING_PLAN: SeatingPlanSettings = { pattern: 'AB_AB', arrangement: 'NONE', hallOrder: 'AS_SELECTED', halls: ['Hall A102'] };

/**
 * The halls a session may take, in order. Hall B201 is left out: its numbering turns back at the foot of a column beside a
 * damaged seat, which would put two students of one paper side by side (EP-09-R3).
 */
const HALLS_IN_ORDER: readonly string[] = [...SEATING_PLAN.halls, ...EXAM_HALLS.map((h) => h.name).filter((n) => n !== 'Hall B201' && !SEATING_PLAN.halls.includes(n))];

/** The plan of a session: the same settings every time, with the fewest halls (in order) that seat everyone. */
export function planOf(session: ExamSessionData): SeatingPlanSettings {
  if (CLASS_SIZE === 0) return SEATING_PLAN;
  const halls = remember(hallsOfSession, `${session.date} ${session.session}`, () => {
    const students = sessionStudents(session);
    const order = session.papers.map((p) => p.qpCode);
    const enough = HALLS_IN_ORDER.findIndex((_, i) => expectedSeating(students, { ...SEATING_PLAN, halls: HALLS_IN_ORDER.slice(0, i + 1) }, order).unseated.length === 0);
    if (enough < 0) throw new Error(`The halls of the data set cannot seat the ${students.length} students of ${session.date} ${session.session}`);
    return HALLS_IN_ORDER.slice(0, enough + 1);
  });
  return { ...SEATING_PLAN, halls };
}
const hallsOfSession = new Map<string, string[]>();

/**
 * A throw-away hall far too small for any session (EP-09-R5): 2 x 2 seats, numbered down the columns (1, 2 | 3, 4),
 * with seat 3 (row 1, column 2) damaged, so 3 usable seats (EP-09-R2) against the 10 students of a session. The Seating
 * spec adds it through Exam Halls, only previews a plan in it (never saves one), and deletes it again.
 */
export const SHORT_HALL: HallData = {
  name: 'Hall TMP SEAT', rows: 2, columns: 2, numberingOrder: 'Vertical', direction: 'Straight', occupants: 4, damaged: [{ row: 1, column: 2 }],
};

/** The plan of the data set with its halls swapped for the short hall (pattern, seed and hall order kept). */
export const SHORT_PLAN: SeatingPlanSettings = { ...SEATING_PLAN, halls: [SHORT_HALL.name] };

/** The screen's own words (SeatingPlansPage.tsx, seating-plans.service.ts). */
export const SEATING_TEXT = {
  locked: 'This plan is locked. Unlock it to change the seating.',
  deletePrompt: 'Delete the saved plan for this session?',
  /** The warning over the galley when the halls are too small. */
  unseated: (count: number, short: number) => `${count} student(s) have no seat: the selected halls are ${short} seats short.`,
  /** The question Save asks when some students have no seat (EP-09-R5 says such a plan must not be saved at all). */
  saveAnyway: (count: number) => `${count} student(s) have no seat because the halls are too small. Save anyway?`,
  /** The question Save asks while the list is narrowed to some of the students. */
  filterOn: 'A filter is on, so only the filtered students will be in this plan. Save anyway?',
  serverLockedSave: 'This plan is locked. Unlock it before saving changes.',
  serverLockedDelete: 'This plan is locked. Unlock it before deleting it.',
} as const;

const hallByName = (name: string): HallData => {
  const hall = [...EXAM_HALLS, SHORT_HALL].find((h) => h.name === name);
  if (!hall) throw new Error(`No exam hall ${name} in the data set`);
  return hall;
};

/** A student as the seating screen knows them. */
export interface SeatCandidate {
  student: StudentData;
  registerNo: string;
  branch: BranchCode;
  /** The department name the screen shows in the Branch filter and the split-up. */
  branchName: string;
  section: string;
  gender: 'MALE' | 'FEMALE';
  /** The paper written in the session: its question paper code. */
  paperKey: string;
}

export interface SessionPaper {
  entry: TimetableEntry;
  qpCode: string;
  students: SeatCandidate[];
}

/** One date and session of the exam, with its papers in the order the screen lists them (by Q.P. code). */
export interface ExamSessionData {
  date: string;
  session: SessionCode;
  papers: SessionPaper[];
  /** True when at least one paper is a written examination (such sessions are seated). */
  written: boolean;
}

const natural = byNumber;
const branchName = (branch: BranchCode) => BATCH2022.branches[branch === 'CSE' ? 0 : 1].name;

/** Every dated session of an exam's timetable, in date order. A question paper two batches share is one paper here. */
export const examSessions = (exam: number): ExamSessionData[] => remember(sessionsOf, String(exam), () => sessionsIn(exam));
const sessionsOf = new Map<string, ExamSessionData[]>();

function sessionsIn(exam: number): ExamSessionData[] {
  const bySlot = new Map<string, ExamSessionData>();
  for (const entry of timetableOfSemester(exam)) {
    // Labs, projects and viva are not dated on the exam timetable (app main 5d09268; EP-13-R4) and are held in the
    // laboratories, so they never share a seated session with a written paper (semester 3: CS3007 fell on EC3006's day).
    if (!entry.written) continue;
    const key = `${entry.examDate}|${entry.session}`;
    const slot = bySlot.get(key) ?? { date: entry.examDate, session: entry.session, papers: [], written: false };
    // A regular paper is written by everyone on the batch's roll; an arrear paper only by those who carry it.
    const students = writersOf(entry, exam).map((student) => ({
      student,
      registerNo: expectedRegisterNo(student),
      branch: entry.subject.branch,
      branchName: branchName(entry.subject.branch),
      section: student.section,
      gender: student.gender === 'Male' ? ('MALE' as const) : ('FEMALE' as const),
      paperKey: entry.qpCode,
    }));
    const shared = slot.papers.find((p) => p.qpCode === entry.qpCode);
    if (shared) {
      shared.students.push(...students);
      if (shared.entry.arrear) shared.entry = entry;
    } else {
      slot.papers.push({ entry, qpCode: entry.qpCode, students });
    }
    slot.written ||= entry.written;
    bySlot.set(key, slot);
  }
  const sessions = [...bySlot.values()];
  for (const s of sessions) s.papers.sort((a, b) => a.qpCode.localeCompare(b.qpCode) || a.entry.subject.code.localeCompare(b.entry.subject.code));
  return sessions.sort((a, b) => a.date.localeCompare(b.date) || a.session.localeCompare(b.session));
}

/** The sessions that are seated: those with a written paper. */
export const seatingSessions = (exam: number): ExamSessionData[] => examSessions(exam).filter((s) => s.written);

/** Days with practicals or project work only: held in the laboratories, no seating plan. */
export const practicalOnlySessions = (exam: number): ExamSessionData[] => examSessions(exam).filter((s) => !s.written);

/** The exam days the date list offers: every dated day of the timetable, once. */
export const examDays = (exam: number): string[] => [...new Set(examSessions(exam).map((s) => s.date))];

/** All the students of a session (each writes one paper here). */
export const sessionStudents = (session: ExamSessionData): SeatCandidate[] => session.papers.flatMap((p) => p.students);

export interface ExpectedSeat {
  candidate: SeatCandidate;
  hall: string;
  seatNo: number;
  row: number;
  column: number;
}

export interface ExpectedHallUse {
  hall: string;
  capacity: number;
  used: number;
  unused: number;
}

export interface ExpectedSeating {
  seats: ExpectedSeat[];
  halls: ExpectedHallUse[];
  required: number;
  available: number;
  unseated: SeatCandidate[];
}

/** Seat numbers a student can be given in a hall: 1..occupants without the damaged ones, ascending. */
export function allocatableSeatNumbers(hall: HallData): number[] {
  const damaged = new Set(hall.damaged.map((d) => seatNumberAt(hall, d)).filter((n): n is number => n !== null));
  return Array.from({ length: hall.occupants }, (_, i) => i + 1).filter((n) => !damaged.has(n));
}

const orderHalls = (halls: HallData[], order: HallFillOrderCode): HallData[] => {
  if (order === 'NAME') return [...halls].sort((a, b) => natural(a.name, b.name));
  if (order === 'CAPACITY') return [...halls].sort((a, b) => b.occupants - a.occupants || natural(a.name, b.name));
  return [...halls];
};

const orderStudents = (students: SeatCandidate[], arrangement: SeatingArrangementCode): SeatCandidate[] => {
  const key = (s: SeatCandidate) => (arrangement === 'BRANCH' ? s.branchName : arrangement === 'SECTION' ? s.section : arrangement === 'GENDER' ? s.gender : '');
  return [...students].sort((a, b) => natural(key(a), key(b)) || natural(a.registerNo, b.registerNo));
};

/**
 * The seats the app gives the students of a session, worked out the way the screen does it: halls in fill order, each
 * hall's seats in number order without the damaged ones; papers taken two at a time (A and B), a bench being two
 * consecutive seats; when one paper runs out the next one takes its place; when nothing is left to pair with, the empty
 * side's seats stay empty. FIT simply fills the seats in order.
 */
export function expectedSeating(
  students: readonly SeatCandidate[],
  plan: SeatingPlanSettings = SEATING_PLAN,
  paperOrder: readonly string[] = [...new Set(students.map((s) => s.paperKey))],
): ExpectedSeating {
  const halls = orderHalls(plan.halls.map(hallByName), plan.hallOrder).map((hall) => {
    const where = new Map<number, { row: number; column: number }>();
    expectedSeatGrid(hall).forEach((cells, r) => cells.forEach((n, c) => n !== null && where.set(n, { row: r + 1, column: c + 1 })));
    return { hall, numbers: allocatableSeatNumbers(hall), where };
  });
  const papers = paperOrder.map((key) => orderStudents(students.filter((s) => s.paperKey === key), plan.arrangement));
  const seats: ExpectedSeat[] = [];
  const cursor = { hall: 0, seat: 0 };
  const settle = (): boolean => {
    while (cursor.hall < halls.length && cursor.seat >= (halls[cursor.hall]?.numbers.length ?? 0)) {
      cursor.hall += 1;
      cursor.seat = 0;
    }
    return cursor.hall < halls.length;
  };
  const place = (candidate: SeatCandidate): boolean => {
    if (!settle()) return false;
    const current = halls[cursor.hall]!;
    const seatNo = current.numbers[cursor.seat]!;
    const at = current.where.get(seatNo)!;
    seats.push({ candidate, hall: current.hall.name, seatNo, row: at.row, column: at.column });
    cursor.seat += 1;
    return true;
  };

  if (plan.pattern === 'FIT') {
    for (const paper of papers) for (const s of paper) place(s);
  } else {
    let nextPaper = 0;
    const load = () => [...(papers[nextPaper++] ?? [])];
    let a = load();
    let b = load();
    let bench = 0;
    let first = true;
    while (a.length + b.length > 0) {
      if (a.length === 0 && nextPaper < papers.length) a = load();
      if (b.length === 0 && nextPaper < papers.length) b = load();
      if (!settle()) break;
      const position = cursor.seat % 2;
      if (!first && position === 0) bench += 1;
      first = false;
      const wantsA = plan.pattern === 'AB_AB' ? position === 0 : plan.pattern === 'BA_BA' ? position === 1 : bench % 2 === 0;
      const queue = wantsA ? a : b;
      if (queue.length === 0) {
        cursor.seat += 1;
        continue;
      }
      if (!place(queue.shift()!)) break;
    }
  }

  const seated = new Set(seats.map((s) => s.candidate.registerNo));
  const uses = halls.map((h) => {
    const used = seats.filter((s) => s.hall === h.hall.name).length;
    return { hall: h.hall.name, capacity: h.numbers.length, used, unused: h.numbers.length - used };
  });
  return {
    seats,
    halls: uses,
    required: students.length,
    available: uses.reduce((n, u) => n + u.capacity, 0),
    unseated: papers.flat().filter((s) => !seated.has(s.registerNo)),
  };
}

/** The plan of the data set for a session (every student of the session, papers in the screen's order). */
export const expectedSessionSeating = (session: ExamSessionData): ExpectedSeating =>
  expectedSeating(sessionStudents(session), planOf(session), session.papers.map((p) => p.qpCode));

/** What a seated cell of the galley says when hovered: "Seat 3: Arun Prasad (731222104001) · QPCS1001". */
export const seatTitle = (seat: ExpectedSeat): string =>
  `Seat ${seat.seatNo}: ${seat.candidate.student.name} (${seat.candidate.registerNo}) · ${seat.candidate.paperKey}`;

/** What the three printed reports of a plan must say (SeatingPrint.tsx), sheet by sheet. */
export function expectedSeatingReports(session: ExamSessionData): { title: string; register: string[][]; hallLists: { heading: string; rows: string[][] }[]; charts: { heading: string; seated: string[][]; damaged: number }[] } {
  const seating = expectedSessionSeating(session);
  const halls = seating.halls.filter((h) => h.used > 0).map((h) => ({ name: h.hall, seats: seating.seats.filter((s) => s.hall === h.hall).sort((a, b) => a.seatNo - b.seatNo) }));
  return {
    title: `End semester exam · ${session.date.split('-').reverse().join('-')} ${session.session === 'FORENOON' ? 'FN' : 'AN'}`,
    register: [...seating.seats].sort((a, b) => natural(a.candidate.registerNo, b.candidate.registerNo)).map((s) => [s.candidate.registerNo, s.candidate.student.name, s.hall, String(s.seatNo)]),
    hallLists: halls.map((h) => ({ heading: `${h.name}: students`, rows: h.seats.map((s) => [String(s.seatNo), s.candidate.registerNo, s.candidate.student.name, s.candidate.paperKey]) })),
    charts: halls.map((h) => ({ heading: `${h.name}: seating chart`, seated: h.seats.map((s) => [String(s.seatNo), s.candidate.registerNo]), damaged: damagedSeatTitles(h.name).length })),
  };
}

/** Damaged seats of a hall that carry a number, as the galley titles them ("Seat 2: damaged"). */
export const damagedSeatTitles = (hallName: string): string[] => {
  const hall = hallByName(hallName);
  return hall.damaged
    .map((d) => seatNumberAt(hall, d))
    .filter((n): n is number => n !== null)
    .map((n) => `Seat ${n}: damaged`);
};

/* ---------- the confirmed rules, checked on a saved plan ---------- */

/** One seat of a saved plan, as the screen loads it. */
export interface PlanSeat {
  hallId: number;
  row: number;
  column: number;
  seatNo: number;
  studentId: number;
  paperKey: string;
}

/** A hall as the screen loads it (only what the checks read). */
export interface PlanHall {
  id: number;
  name: string;
  damagedSeats: readonly { row: number; column: number }[];
}

export interface SeatingRuleBreaks {
  /** EP-09-R1: writers of the session with no seat. */
  unseatedWriters: number[];
  /** EP-09-R1: students given more than one seat. */
  seatedTwice: number[];
  /** EP-09-R1: seats given to more than one student ("hall seat N"). */
  sharedSeats: string[];
  /** EP-09-R2: damaged seats given to a student. */
  damagedUsed: string[];
  /** EP-09-R3: two students of the same paper next to each other on a row ("hall row r: columns c and c+1, paper"). */
  samePaperNeighbours: string[];
}

/**
 * What breaks EP-09-R1, R2 and R3 in a saved plan. "Side by side" is taken the way a hall superintendent sees it: two
 * seated students in the same row of the same hall, in neighbouring columns.
 */
export function seatingRuleBreaks(seats: readonly PlanSeat[], halls: readonly PlanHall[], writerIds: readonly number[]): SeatingRuleBreaks {
  const hallName = (id: number) => halls.find((h) => h.id === id)?.name ?? `hall ${id}`;
  const count = <T>(items: T[]) => items.reduce((m, k) => m.set(k, (m.get(k) ?? 0) + 1), new Map<T, number>());
  const repeated = <T>(items: T[]) => [...count(items)].filter(([, n]) => n > 1).map(([k]) => k);
  const seatedIds = new Set(seats.map((s) => s.studentId));
  const at = new Map(seats.map((s) => [`${s.hallId}:${s.row}:${s.column}`, s]));
  return {
    unseatedWriters: writerIds.filter((id) => !seatedIds.has(id)),
    seatedTwice: repeated(seats.map((s) => s.studentId)),
    sharedSeats: repeated(seats.map((s) => `${hallName(s.hallId)} seat ${s.seatNo}`)),
    damagedUsed: seats
      .filter((s) => halls.find((h) => h.id === s.hallId)?.damagedSeats.some((d) => d.row === s.row && d.column === s.column))
      .map((s) => `${hallName(s.hallId)} seat ${s.seatNo}`),
    samePaperNeighbours: seats
      .filter((s) => at.get(`${s.hallId}:${s.row}:${s.column + 1}`)?.paperKey === s.paperKey)
      .map((s) => `${hallName(s.hallId)} row ${s.row}: columns ${s.column} and ${s.column + 1}, ${s.paperKey}`),
  };
}

export const NO_RULE_BREAKS: SeatingRuleBreaks = { unseatedWriters: [], seatedTwice: [], sharedSeats: [], damagedUsed: [], samePaperNeighbours: [] };

/** dd-mm-yyyy (weekday), as the Examination date list shows an exam day. */
export const examDayLabel = (date: string): string =>
  `${date.split('-').reverse().join('-')} (${new Date(`${date}T00:00:00Z`).toLocaleDateString('en-IN', { weekday: 'short', timeZone: 'UTC' })})`;

