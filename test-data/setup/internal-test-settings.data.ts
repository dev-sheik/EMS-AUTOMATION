import { BATCH2022 } from './programmes-branches.data';

/**
 * Internal Test Settings (SU-15): the internal tests of a programme category (level), each with the components it has
 * (marks, TQA, attendance) and its maximum marks per kind of paper (theory, practical, project).
 *
 * The tests belong to the UG level of batch 2022 and serve every semester: the Internal Test Timetable dates the papers
 * of each test per exam cycle, Internal Test Attendance takes attendance against it (the screen opens on the first test
 * that has attendance) and Internal Marks Processing records the internal mark of each subject.
 *
 * The app does not convert test marks into the internal mark: Internal Marks Processing takes the internal mark as typed,
 * on the subject's own scale (theory out of 40, laboratory out of 60, see subjects.data). The maximum marks here are the
 * scale each test is written on.
 */

/** The maximum marks of one kind of paper; null leaves the box empty. */
export interface TestMaxima {
  test: number | null;
  tqa: number | null;
  hoursPerMark: number | null;
}

export interface InternalTestData {
  code: string;
  name: string;
  hasMark: boolean;
  hasTqa: boolean;
  hasAttendance: boolean;
  theory: TestMaxima;
  practical: TestMaxima;
  project: TestMaxima;
  /** yyyy-mm-dd, or empty */
  closureDate: string;
  prescribedHours: number | null;
  generalCode: string;
  generalName: string;
}

/** The programme category the tests belong to, as the "Programme category" drop-down names it. */
export const INTERNAL_TEST_LEVEL = BATCH2022.level.name;

/** The kinds of paper as the "Assessment configuration" table names them, with the data key of each. */
export const PAPER_KINDS = [
  { key: 'theory', label: 'Theory' },
  { key: 'practical', label: 'Practical' },
  { key: 'project', label: 'Project' },
] as const;

const marks = (test: number | null, tqa: number | null = null, hoursPerMark: number | null = null): TestMaxima => ({ test, tqa, hoursPerMark });

/**
 * Two continuous internal assessment tests with attendance, then a model examination on the full syllabus. Theory tests
 * are written out of 50 (the model out of 100); laboratories and project work are assessed out of 100.
 */
export const INTERNAL_TESTS: readonly InternalTestData[] = [
  {
    code: 'CIA1',
    name: 'Continuous Internal Assessment I',
    hasMark: true,
    hasTqa: false,
    hasAttendance: true,
    theory: marks(50),
    practical: marks(100),
    project: marks(100),
    closureDate: '',
    prescribedHours: 45,
    generalCode: 'CIA',
    generalName: 'Continuous Internal Assessment',
  },
  {
    code: 'CIA2',
    name: 'Continuous Internal Assessment II',
    hasMark: true,
    hasTqa: false,
    hasAttendance: true,
    theory: marks(50),
    practical: marks(100),
    project: marks(100),
    closureDate: '',
    prescribedHours: 45,
    generalCode: 'CIA',
    generalName: 'Continuous Internal Assessment',
  },
  {
    code: 'MODEL',
    name: 'Model Examination',
    hasMark: true,
    hasTqa: false,
    hasAttendance: false,
    theory: marks(100),
    practical: marks(100),
    project: marks(100),
    closureDate: '',
    prescribedHours: null,
    generalCode: 'MODEL',
    generalName: 'Model Examination',
  },
];

/** A throw-away test for the add, edit and delete test. */
export const TEMPORARY_INTERNAL_TEST: InternalTestData = {
  code: 'TMPE2E',
  name: 'Temporary Test E2E',
  hasMark: true,
  hasTqa: false,
  hasAttendance: false,
  theory: marks(25),
  practical: marks(null),
  project: marks(null),
  closureDate: '',
  prescribedHours: null,
  generalCode: '',
  generalName: '',
};

/** The edit made to the temporary test: TQA and attendance switched on, with their values. */
export const EDITED_TEMPORARY_INTERNAL_TEST: InternalTestData = {
  ...TEMPORARY_INTERNAL_TEST,
  name: 'Temporary Test E2E (edited)',
  hasTqa: true,
  hasAttendance: true,
  theory: marks(30, 10, 2),
  closureDate: `${BATCH2022.year}-10-15`,
  prescribedHours: 40,
};
