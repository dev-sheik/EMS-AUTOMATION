import { byNumber, remember } from '../remember';
import { AttemptCycle, plannedOutcome } from '../results/marks-plan.data';
import { StudentData, expectedRegisterNo } from '../setup/students.data';
import { SubjectData } from '../setup/subjects.data';
import { SESSION_LABEL, TimetableEntry, shortDate, supplementaryTimetable, timetableOfSemester } from './exam-timetable.data';
import { expectedRollOf } from './nominal-roll.data';

/**
 * End Semester Attendance (EP-13): who was present at each question paper of an exam cycle. The invigilator's sheet
 * starts with everyone present and the absentees are unticked; once a paper's sheet is saved, its absentees are left out
 * of dummy numbering (and their VAL mark must be AB in mark entry).
 *
 * The screen lists every paper on the cycle's timetable that has a Q.P. code, with the students the saved nominal roll
 * registers for it. It does not need a seating plan: with one, each student's hall and seat are shown as well.
 *
 * Everything below is worked out from the curriculum, the roll and the marks plan, so it serves every cycle: the regular
 * papers of the semester (the published timetable) and, from the semester 2 cycle on, the arrear papers the marks plan
 * retakes there (the app puts pending arrears on the next roll by itself). The supplementary cycle has arrears only.
 *
 * A question paper is one sheet whoever writes it: when a senior writes an arrear that is a junior batch's regular paper,
 * both batches are on that one sheet, in register number order.
 */

/** One student on a paper's sheet. */
export interface PaperStudent {
  student: StudentData;
  registerNo: string;
  /** False for an attempt the marks plan has as ABSENT. */
  present: boolean;
}

/** One question paper of a cycle as the attendance screen shows it. */
export interface AttendancePaperPlan {
  qpCode: string;
  subject: SubjectData;
  /** Regular when it is some batch's own paper in the cycle (seniors with an arrear in it included), else Arrear. */
  kind: 'Regular' | 'Arrear';
  /** The published date and session of the paper (regular or arrear); null only if the timetable data has none. */
  timetable: TimetableEntry | null;
  /** Everyone registered for the paper, in register number order (the screen's order). */
  students: PaperStudent[];
}

/** Whether the marks plan has the student absent from the paper in that cycle (Naveen Kumar, EC2002, semester 2). */
export const isPlannedAbsent = (admissionNo: string, subjectCode: string, cycle: AttemptCycle): boolean =>
  plannedOutcome(admissionNo, subjectCode)?.attempts.find((a) => a.cycle === cycle)?.result === 'ABSENT';

const byRegisterNo = (a: PaperStudent, b: PaperStudent) => byNumber(a.registerNo, b.registerNo);

const sheet = (students: StudentData[], subject: SubjectData, cycle: AttemptCycle): PaperStudent[] =>
  students
    .map((student) => ({ student, registerNo: expectedRegisterNo(student), present: !isPlannedAbsent(student.admissionNo, subject.code, cycle) }))
    .sort(byRegisterNo);

/** The app's exam order: date, then session (forenoon first), then Q.P. code. */
const examOrder = (a: TimetableEntry, b: TimetableEntry) =>
  Number(!a.written) - Number(!b.written) || // practicals and projects are undated now: the app lists undated papers last
  (a.written ? a.examDate.localeCompare(b.examDate) : 0) || (a.session === b.session ? 0 : a.session === 'FORENOON' ? -1 : 1) || a.qpCode.localeCompare(b.qpCode);

/** The students an entry of the timetable is for: the batch's whole class, or those of it who carry the arrear. */
export const writersOf = (e: TimetableEntry, cycle: AttemptCycle): StudentData[] =>
  expectedRollOf(e.subject.branch, cycle, e.batch)
    .filter((line) => !e.arrear || line.arrears.some((a) => a.code === e.subject.code))
    .map((line) => line.student);

/** Every paper of a cycle: the regular papers in exam order, then the papers written only as arrears, by Q.P. code. */
export const attendancePapers = (cycle: AttemptCycle): AttendancePaperPlan[] => remember(papersOf, String(cycle), () => papersOfCycle(cycle));
const papersOf = new Map<string, AttendancePaperPlan[]>();

function papersOfCycle(cycle: AttemptCycle): AttendancePaperPlan[] {
  const byCode = new Map<string, TimetableEntry[]>();
  for (const e of typeof cycle === 'number' ? timetableOfSemester(cycle) : supplementaryTimetable()) byCode.set(e.qpCode, [...(byCode.get(e.qpCode) ?? []), e]);
  const papers = [...byCode.values()].map((entries) => ({ entry: entries.find((e) => !e.arrear) ?? (entries[0] as TimetableEntry), entries }));
  const plan = ({ entry, entries }: (typeof papers)[number]): AttendancePaperPlan => ({
    qpCode: entry.qpCode,
    subject: entry.subject,
    kind: entry.arrear ? 'Arrear' : 'Regular',
    // Practicals and projects are no longer dated on the timetable (app change 2026-12-21), so their line has no date.
    timetable: entry.written ? entry : null,
    students: sheet(entries.flatMap((e) => writersOf(e, cycle)), entry.subject, cycle),
  });
  return [
    ...papers.filter((p) => !p.entry.arrear).sort((a, b) => examOrder(a.entry, b.entry)).map(plan),
    ...papers.filter((p) => p.entry.arrear).sort((a, b) => a.entry.qpCode.localeCompare(b.entry.qpCode)).map(plan),
  ];
}

/** The papers of a cycle that nobody writes as a regular paper: arrears only. */
export const arrearPapers = (cycle: AttemptCycle): AttendancePaperPlan[] => attendancePapers(cycle).filter((p) => p.kind === 'Arrear');

export const absenteesOf = (paper: AttendancePaperPlan): PaperStudent[] => paper.students.filter((s) => !s.present);
export const presentOf = (paper: AttendancePaperPlan): PaperStudent[] => paper.students.filter((s) => s.present);

/** The Date column: "dd-mm-yyyy FN". */
export const paperDateText = (e: TimetableEntry): string => `${shortDate(e.examDate)} ${SESSION_LABEL[e.session]}`;

/**
 * A paper's subject as the paper lists of End Semester Attendance and Dummy Numbering show it. The app adds "(+n)" for n
 * more subjects on the same paper, but it also counts the same subject of a batch that is not writing it yet (app finding
 * of 2026-12-26). So only the name is checked here; who writes the paper is checked by the number registered.
 */
export const paperNameText = (subjectName: string): RegExp => new RegExp(`^${subjectName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}( \\(\\+\\d+\\))?$`);

/** The abstract line above the sheet (whole paper, no hall chosen). */
export const abstractText = (registered: number, absent: number): string =>
  `Total registered: ${registered} · Present: ${registered - absent} · Absent: ${absent}`;

/** What the screen says on a paper whose attendance is not taken yet, and when no paper matches the filters. */
export const ATTENDANCE_TEXT = {
  notTaken: '(attendance not taken yet; everyone shows as present)',
  nobodyAbsent: 'Nobody is absent.',
  noMatch: 'No question papers match these filters.',
  noSeats: 'This paper has no seats in a saved seating plan yet. Save the plan under Seating Plans to mark attendance hall by hall.',
  withSeats: "Mark the absentees hall by hall, as on the invigilator's sheet; saving always covers the whole paper.",
  exportFile: 'absentees.xlsx',
} as const;

/** The first line of the absentees export: "Absentees: <Q.P. code> <subject> <yyyy-mm-dd> <FN|AN>". */
export const absenteesExportTitle = (e: TimetableEntry): string => `Absentees: ${e.qpCode} ${e.subject.name} ${e.examDate} ${SESSION_LABEL[e.session]}`;
