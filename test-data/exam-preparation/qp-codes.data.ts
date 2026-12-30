import { BATCH_YEAR } from '../../config';
import { batchSemester, batchesInExam, hasBatch } from '../setup/batches.data';
import { BRANCH_CODE, BranchCode } from '../setup/programmes-branches.data';
import { cycleOfSemester } from '../setup/exam-settings.data';
import { largestClassFrom } from '../setup/students.data';
import { SubjectData, subjectsOf } from '../setup/subjects.data';
import { arrearPapersOf, expectedRoll, regularSubjects } from './nominal-roll.data';

/**
 * Question Paper Code Assignment (EP-04): every subject written in an exam cycle gets a question paper (Q.P.) code, the
 * code printed on the question paper and used from then on (setters, timetable, dummy numbers, marks).
 *
 * A Q.P. code belongs to ONE exam cycle (dev change 2026-12-21): the app no longer carries a code over to a later exam,
 * and refuses a code already used in another cycle, so a subject written again in a later exam needs a new code. Our
 * subject codes differ per branch (CS1002 and EC1002 are different subjects), so the code is "QP" + the subject code in
 * exam number = its semester (batch 2022's own exam), "QP<code>A<n>" when it is written again in exam n, and "QP<code>S"
 * in the supplementary exam. "Again" is an arrear, or a later batch writing it as its regular paper: when both happen in
 * one exam, seniors and juniors write the same question paper and so share the one code.
 */
export const qpCodeOf = (subject: Pick<SubjectData, 'code' | 'semester'>, exam?: number | 'SUPPLEMENTARY'): string => {
  if (exam === undefined || exam === subject.semester) return `QP${subject.code}`;
  return exam === 'SUPPLEMENTARY' ? `QP${subject.code}S` : `QP${subject.code}A${exam}`;
};

/**
 * The code Auto-generate makes for a subject in its batch's own exam (EP-04-R4): two-digit year, O or E, department code,
 * semester and serial number, e.g. 22O10411 for CS1001 in NOV/DEC 2022.
 */
export function autoQpCodeOf(subject: SubjectData, exam: number): string {
  const cycle = cycleOfSemester(exam);
  return `${String(cycle.year % 100).padStart(2, '0')}${cycle.semester === 'Odd' ? 'O' : 'E'}${BRANCH_CODE[subject.branch]}${subject.semester}${subject.serial}`;
}

/** One line of the screen: a subject as one batch of one department writes it. */
export interface QpLine {
  subject: SubjectData;
  /** The department code shown as the course (104 for CSE). */
  course: string;
  batchYear: number;
  /** "registered / eligible": students on the nominal roll for it / students of the batch in that semester. */
  units: string;
  /**
   * The same once a student has joined the class after this exam (lateral entry, a rejoin): the app counts a past exam's
   * eligible students from the class as it is today. Absent when nobody joins later.
   */
  laterUnits?: string;
  qpCode: string;
  /** Written by the batch as an arrear (the line carries an "Arrear" tag). */
  arrear: boolean;
}

/** The arrear papers the students of a batch's branch write at an exam, with how many write each. */
export function arrearPapers(branch: BranchCode, exam: number, batch: number = BATCH_YEAR): { subject: SubjectData; students: number }[] {
  const counts = new Map<string, { subject: SubjectData; students: number }>();
  for (const line of expectedRoll(branch, exam, batch)) {
    for (const subject of arrearPapersOf(line.student.admissionNo, exam)) {
      const found = counts.get(subject.code) ?? { subject, students: 0 };
      found.students += 1;
      counts.set(subject.code, found);
    }
  }
  return [...counts.values()];
}

/** The lines of one batch's branch in an exam: its regular subjects, then its arrears. */
function qpLinesOf(branch: BranchCode, exam: number, batch: number): QpLine[] {
  const semester = batchSemester(batch, exam);
  const students = expectedRoll(branch, exam, batch).length;
  const later = largestClassFrom(branch, batch, semester);
  const line = { course: BRANCH_CODE[branch], batchYear: batch };
  // An arrear line is out of those registered for it (the app cannot know who has the arrear before results).
  return [
    ...regularSubjects(branch, semester).map((subject) => ({
      ...line,
      subject,
      units: `${students} / ${students}`,
      ...(later > students ? { laterUnits: `${students} / ${later}` } : {}),
      qpCode: qpCodeOf(subject, exam),
      arrear: false,
    })),
    ...arrearPapers(branch, exam, batch).map(({ subject, students: writing }) => ({
      ...line,
      subject,
      units: `${writing} / ${writing}`,
      qpCode: qpCodeOf(subject, exam),
      arrear: true,
    })),
  ];
}

/**
 * The lines the screen lists for an end-semester exam with its default filters (registered students): every batch that
 * writes it, each with its own line, so a senior's arrear and the juniors' regular paper are two lines with one code.
 */
export const expectedQpLines = (exam: number): QpLine[] =>
  (['CSE', 'ECE'] as const).flatMap((branch) => batchesInExam(exam).flatMap((batch) => qpLinesOf(branch, exam, batch)));

/**
 * Subjects that belong to the same kind of exam (odd or even semester) but that nobody writes in this one: the screen
 * lists them under Students: Unregistered, with no batch. The app only offers a cycle the subjects of its own academic
 * year, so they are those of the batch admitted that year: for exam 1 batch 2022's semester 3, 5 and 7 subjects, for
 * exam 3 batch 2023's. Without a batch of that year in the data set there are none. The app leaves internships out.
 */
export function unregisteredSubjects(exam: number): SubjectData[] {
  const batch = cycleOfSemester(exam).year;
  if (!hasBatch(batch)) return [];
  const semester = batchSemester(batch, exam);
  return (['CSE', 'ECE'] as const).flatMap((branch) => subjectsOf(branch).filter((s) => s.semester % 2 === semester % 2 && s.semester > semester));
}
