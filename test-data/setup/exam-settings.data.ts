import { HOLIDAY_YEAR } from './holidays.data';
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
  /** True for the one cycle that must be the current one when the data set is ready. */
  current: boolean;
}

/**
 * Exam cycles cannot be deleted from the screen, so the data set adds exactly two: the end-semester exam the 2022 batch
 * is sitting (current) and its supplementary cycle (kept ready, switched to and back only by a test).
 */
export const EXAM_CYCLES: readonly ExamCycleData[] = [
  { year: HOLIDAY_YEAR, semester: 'Odd', term: 'End semester', name: 'END SEMESTER NOV/DEC 2026', current: true },
  { year: HOLIDAY_YEAR, semester: 'Odd', term: 'Supplementary', name: 'SUPPLEMENTARY DEC 2026', current: false },
];

/** What the cycle table shows in its Semester and Term columns. */
export const CURRENT_CYCLE = EXAM_CYCLES.find((c) => c.current)!;
