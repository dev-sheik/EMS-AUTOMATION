import { AttemptCycle, arrearsWrittenIn, plannedOutcome } from '../results/marks-plan.data';
import { StudentData, STUDENTS, expectedRegisterNo } from '../setup/students.data';
import { SubjectData, subjectByCode } from '../setup/subjects.data';
import { SESSION_LABEL, TimetableEntry, shortDate, supplementaryTimetable, timetableOfSemester } from './exam-timetable.data';
import { expectedRoll } from './nominal-roll.data';
import { qpCodeOf } from './qp-codes.data';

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
  kind: 'Regular' | 'Arrear';
  /** The published date and session of the paper (regular or arrear); null only if the timetable data has none. */
  timetable: TimetableEntry | null;
  /** Everyone registered for the paper, in register number order (the screen's order). */
  students: PaperStudent[];
}

/** Whether the marks plan has the student absent from the paper in that cycle (Naveen Kumar, EC2002, semester 2). */
export const isPlannedAbsent = (admissionNo: string, subjectCode: string, cycle: AttemptCycle): boolean =>
  plannedOutcome(admissionNo, subjectCode)?.attempts.find((a) => a.cycle === cycle)?.result === 'ABSENT';

const byRegisterNo = (a: PaperStudent, b: PaperStudent) => a.registerNo.localeCompare(b.registerNo, undefined, { numeric: true });

const sheet = (students: StudentData[], subject: SubjectData, cycle: AttemptCycle): PaperStudent[] =>
  students
    .map((student) => ({ student, registerNo: expectedRegisterNo(student), present: !isPlannedAbsent(student.admissionNo, subject.code, cycle) }))
    .sort(byRegisterNo);

/** The app's exam order: date, then session (forenoon first), then Q.P. code. */
const examOrder = (a: TimetableEntry, b: TimetableEntry) =>
  Number(!a.written) - Number(!b.written) || // practicals and projects are undated now: the app lists undated papers last
  (a.written ? a.examDate.localeCompare(b.examDate) : 0) || (a.session === b.session ? 0 : a.session === 'FORENOON' ? -1 : 1) || a.qpCode.localeCompare(b.qpCode);

/** The regular papers of a semester in the order the screen lists them, each with the department's roll. */
export function regularPapers(semester: number): AttendancePaperPlan[] {
  return timetableOfSemester(semester)
    .filter((e) => !e.arrear) // the timetable's arrear lines are the arrear papers below, not regular ones
    .sort(examOrder)
    .map((e) => ({
      qpCode: e.qpCode,
      subject: e.subject,
      kind: 'Regular' as const,
      // Practicals and projects are no longer dated on the timetable (app change 2026-12-21), so their line has no date.
      timetable: e.written ? e : null,
      students: sheet(expectedRoll(e.subject.branch, semester).map((l) => l.student), e.subject, semester),
    }));
}

/** The arrear papers retaken in a cycle (marks plan), by Q.P. code, each with the students who carry it. */
export function arrearPapers(cycle: AttemptCycle): AttendancePaperPlan[] {
  const bySubject = new Map<string, StudentData[]>();
  for (const a of arrearsWrittenIn(cycle)) {
    const student = STUDENTS.find((s) => s.admissionNo === a.admissionNo) as StudentData;
    bySubject.set(a.subjectCode, [...(bySubject.get(a.subjectCode) ?? []), student]);
  }
  return [...bySubject.entries()]
    .map(([code, students]) => {
      const subject = subjectByCode(code);
      // The published timetable dates every arrear paper: in a semester's cycle in the afternoon after the regular
      // papers, in the supplementary exam on its own timetable.
      const dated = typeof cycle === 'number' ? timetableOfSemester(cycle) : supplementaryTimetable();
      const entry = dated.find((e) => e.arrear && e.subject.code === code);
      const timetable = entry?.written ? entry : null;
      return { qpCode: qpCodeOf(subject, cycle), subject, kind: 'Arrear' as const, timetable, students: sheet(students, subject, cycle) };
    })
    .sort((a, b) => a.qpCode.localeCompare(b.qpCode));
}

/** Every paper of a cycle: a semester's regular papers (exam order) then its arrear papers; the supplementary: arrears only. */
export function attendancePapers(cycle: AttemptCycle): AttendancePaperPlan[] {
  return [...(typeof cycle === 'number' ? regularPapers(cycle) : []), ...arrearPapers(cycle)];
}

export const absenteesOf = (paper: AttendancePaperPlan): PaperStudent[] => paper.students.filter((s) => !s.present);
export const presentOf = (paper: AttendancePaperPlan): PaperStudent[] => paper.students.filter((s) => s.present);

/** The Date column: "dd-mm-yyyy FN". */
export const paperDateText = (e: TimetableEntry): string => `${shortDate(e.examDate)} ${SESSION_LABEL[e.session]}`;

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
