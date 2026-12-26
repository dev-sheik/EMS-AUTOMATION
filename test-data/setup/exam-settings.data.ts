import { BATCH_YEAR } from '../../config';
import type { SettingsGroupData } from './institution.data';

/** Exam Settings groups for the 2022 data set. Values equal to the app's default are included so they are verified too. */
export const EXAM_SETTINGS: readonly SettingsGroupData[] = [
  {
    group: 'Registration',
    values: {
      'Additional credit courses offered per semester': 2,
      'Enrol regular and arrear subjects mandatorily': true,
      'Order register numbers by this many right-side characters (0 to 4)': 0,
    },
  },
  {
    group: 'Timetable',
    values: {
      'Forenoon timetable semester order': 'Ascending',
      'Afternoon timetable semester order': 'Descending',
      'Forenoon session timing': '10:00 AM TO 01:00 PM',
      'Afternoon session timing': '01:30 PM TO 04:30 PM',
    },
  },
  {
    group: 'Marks and grading precision',
    values: {
      'Decimal places in internal and external marks (0 to 2)': 0,
      'Decimal places in total marks (0 to 2)': 0,
      'Decimal places in grade point (1 to 3)': 1,
      'Decimal places in GPA (1 to 3)': 2,
      'Decimal places in CGPA (1 to 3)': 2,
    },
  },
  {
    group: 'Exam processing',
    values: {
      'Fast track examination feature': false,
      'Attempts to carry internal marks (0 turns the feature off)': 0,
      'Prefer dummy numbered mark entry for theory subjects': true,
      'Dummy number auto shuffle mode': false,
      'Answer scripts per cover': 25,
    },
  },
  {
    group: 'Question paper letters',
    values: {
      'Examination duration on the appointment order (hours)': 3,
    },
  },
  {
    group: 'Grade sheets',
    values: { 'Medium of instruction on grade sheets': 'English' },
  },
  {
    group: 'Special result grades',
    values: {
      'Absent in a subject': 'UA',
      'Re-appear in a subject': 'U',
      Withheld: 'WH',
      Withdraw: 'W',
    },
  },
];

export interface ExamCycleData {
  year: number;
  semester: 'Odd' | 'Even';
  term: 'End semester' | 'Supplementary';
  name: string;
  /** True for the cycle made current when it is added (semester 1 on a fresh system); later the flow moves it on. */
  current: boolean;
  /** The exam's number: the semester batch 2022 sits in this cycle (batch 2023 sits two semesters lower, and so on). */
  semesterNo?: number;
}

/**
 * The end-semester exam cycle of one semester of batch 2022. The batches after it write the same exam in their own
 * semester: semester 3's cycle is batch 2023's semester 1 (see batches.data.ts).
 *
 * The app works a student's semester out from the cycle as (cycle year - batch) x 2, plus 1 for an Odd cycle and 2 for
 * an Even one. The cycle year is therefore the academic year the exam belongs to: semester 1 is the 2022 Odd cycle
 * (exams in NOV/DEC 2022), semester 2 the 2022 Even cycle (APR/MAY 2023), ... semester 8 the 2025 Even cycle
 * (APR/MAY 2026). A cycle in 2026 would put the batch in semester 9, past the 8 UG semesters, and its roll stays empty.
 */
export function cycleOfSemester(semesterNo: number): ExamCycleData {
  const year = BATCH_YEAR + Math.floor((semesterNo - 1) / 2);
  const odd = semesterNo % 2 === 1;
  const held = odd ? `NOV/DEC ${year}` : `APR/MAY ${year + 1}`;
  return { year, semester: odd ? 'Odd' : 'Even', term: 'End semester', name: `END SEMESTER ${held}`, current: semesterNo === 1, semesterNo };
}

/**
 * Batch 2022 is taken through all 8 semesters, so there is one end-semester cycle per semester; every other batch writes in
 * the same ones. Exam cycles cannot be edited or deleted from the screen.
 *
 * Which cycle is current moves forward as the batch does (the full flow makes each semester's cycle current before
 * working in it), so the data set does not pin it: a fresh system starts at semester 1, which is made current when it is
 * added. Supplementary cycles are added by the flow when its planned failures need one.
 */
export const EXAM_CYCLES: readonly ExamCycleData[] = Array.from({ length: 8 }, (_, i) => cycleOfSemester(i + 1));

/**
 * The supplementary examination held after semester 8 (JUN/JUL 2026), for final-year students who still have arrears
 * (the marks plan sends one there). It belongs to the same academic year and half as semester 8 (2025, Even), so the
 * batch is still in semester 8 in it; it has no regular papers, only arrears. The full flow adds it after semester 8.
 */
export const SUPPLEMENTARY_CYCLE: ExamCycleData = {
  year: BATCH_YEAR + 3,
  semester: 'Even',
  term: 'Supplementary',
  name: `SUPPLEMENTARY JUN/JUL ${BATCH_YEAR + 4}`,
  current: false,
  semesterNo: 8,
};

/** The first semester's cycle: the one a fresh system starts in. */
export const FIRST_CYCLE = EXAM_CYCLES[0]!;
