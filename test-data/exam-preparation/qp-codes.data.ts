import { BATCH2022, BRANCH_CODE, BranchCode } from '../setup/programmes-branches.data';
import { cycleOfSemester } from '../setup/exam-settings.data';
import { SubjectData, subjectsOf } from '../setup/subjects.data';
import { arrearPapersOf, expectedRoll, regularSubjects } from './nominal-roll.data';

/**
 * Question Paper Code Assignment (EP-04): every subject written in an exam cycle gets a question paper (Q.P.) code, the
 * code printed on the question paper and used from then on (setters, timetable, dummy numbers, marks).
 *
 * A Q.P. code belongs to ONE exam cycle (dev change 2026-12-21): the app no longer carries a code over to a later exam,
 * and refuses a code already used in another cycle, so a subject that comes back as an arrear needs a new code. Our
 * subject codes differ per branch (CS1002 and EC1002 are different subjects), so the code is "QP" + the subject code for
 * the semester the subject belongs to, "QP<code>A<n>" when it is written as an arrear in semester n's exam, and
 * "QP<code>S" in the supplementary exam.
 */
export const qpCodeOf = (subject: Pick<SubjectData, 'code' | 'semester'>, exam?: number | 'SUPPLEMENTARY'): string => {
  if (exam === undefined || exam === subject.semester) return `QP${subject.code}`;
  return exam === 'SUPPLEMENTARY' ? `QP${subject.code}S` : `QP${subject.code}A${exam}`;
};

/** One line of the screen: a subject as one batch of one department writes it. */
export interface QpLine {
  subject: SubjectData;
  /** The department code shown as the course (104 for CSE). */
  course: string;
  batchYear: number;
  /** "registered / eligible": students on the nominal roll for it / students of the batch in that semester. */
  units: string;
  qpCode: string;
  /** Written by the batch as an arrear (the line carries an "Arrear" tag). */
  arrear: boolean;
}

/** The arrear papers a branch's students write at a semester's exam, with how many write each. */
export function arrearPapers(branch: BranchCode, semester: number): { subject: SubjectData; students: number }[] {
  const counts = new Map<string, { subject: SubjectData; students: number }>();
  for (const line of expectedRoll(branch, semester)) {
    for (const subject of arrearPapersOf(line.student.admissionNo, semester)) {
      const found = counts.get(subject.code) ?? { subject, students: 0 };
      found.students += 1;
      counts.set(subject.code, found);
    }
  }
  return [...counts.values()];
}

/** The lines the screen lists for a semester's end-semester exam with its default filters (registered students). */
export function expectedQpLines(semester: number): QpLine[] {
  return (['CSE', 'ECE'] as const).flatMap((branch: BranchCode) => {
    const students = expectedRoll(branch, semester).length;
    // An arrear line is out of those registered for it (the app cannot know who has the arrear before results).
    return [
      ...regularSubjects(branch, semester).map((subject) => ({
        subject,
        course: BRANCH_CODE[branch],
        batchYear: BATCH2022.year,
        units: `${students} / ${students}`,
        qpCode: qpCodeOf(subject),
        arrear: false,
      })),
      ...arrearPapers(branch, semester).map(({ subject, students: writing }) => ({
        subject,
        course: BRANCH_CODE[branch],
        batchYear: BATCH2022.year,
        units: `${writing} / ${writing}`,
        qpCode: qpCodeOf(subject, semester),
        arrear: true,
      })),
    ];
  });
}

/**
 * Subjects of the batch's curriculum that belong to the same kind of exam (odd or even semester) but that nobody writes
 * in this one: the screen lists them under Students: Unregistered, with no batch. For semester 1 those are the batch's
 * semester 3, 5 and 7 subjects, offered the same academic year. The app leaves internships out of the timetable.
 * The app only offers a cycle the subjects of its own academic year, and every batch-2022 subject is of 2022, so from
 * semester 3 (the 2023 cycles) on there are none.
 */
export function unregisteredSubjects(semester: number): SubjectData[] {
  if (cycleOfSemester(semester).year !== BATCH2022.year) return [];
  return (['CSE', 'ECE'] as const).flatMap((branch) =>
    subjectsOf(branch).filter((s) => s.semester !== semester && s.semester % 2 === semester % 2 && s.semester > semester),
  );
}
