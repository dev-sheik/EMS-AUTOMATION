import { BATCH_YEAR, BATCH_YEARS, CLASS_SIZE } from '../../config';
import { PROGRAMME_SEMESTERS, batchSemester, examOfSemester, hasBatch } from './batches.data';
import { PersonalDetails, classmate, personalDetails } from './class-list.data';
import { BRANCH_CODE, BranchCode } from './programmes-branches.data';
import { INSTITUTION_CODE } from './institution.data';
import { byText, remember } from '../remember';

export interface StudentData {
  branch: BranchCode;
  /** The batch the student was admitted to (the first two digits of the admission number). */
  batch: number;
  admissionNo: string;
  name: string;
  initial: string;
  gender: 'Male' | 'Female';
  /** yyyy-mm-dd */
  dateOfBirth: string;
  admissionDate: string;
  rollNo: string;
  section: string;
  guardianName: string;
  guardianRelation: string;
  phone: string;
  email: string;
  /** The semester a lateral entry student joined in (3, the second year); everyone else starts in semester 1. */
  lateralFrom?: number;
  /** Address, blood group and the like. Only full classes have them: the ten named students alone were entered without. */
  details?: PersonalDetails;
  /** One of the students the class is filled up with (see class-list.data): nothing special happens to them. */
  classmate?: true;
}

/** The last two digits of a batch year, e.g. "22": admission and register numbers carry them. */
const yearDigits = (batch: number): string => String(batch).slice(-2);

/** A student's admission number from branch, serial and batch, e.g. ('CSE', 3) -> "22CSE003", ('CSE', 3, 2023) -> "23CSE003". */
export const admissionNoOf = (branch: BranchCode, n: number, batch: number = BATCH_YEAR): string => `${yearDigits(batch)}${branch}${String(n).padStart(3, '0')}`;

/** A section holds 50 students: a class of 100 has sections A and B, by roll number (someone who joins later is in the last). */
const SECTION_SIZE = 50;
const LAST_SECTION = Math.max(1, Math.ceil(CLASS_SIZE / SECTION_SIZE));
const sectionOf = (n: number): string => 'ABCD'.charAt(Math.min(LAST_SECTION, Math.ceil(n / SECTION_SIZE)) - 1);

const studentOfBatch =
  (batch: number) =>
  (branch: BranchCode, n: number, name: string, initial: string, gender: 'Male' | 'Female', dateOfBirth: string, guardianName: string): StudentData => ({
    branch,
    batch,
    admissionNo: admissionNoOf(branch, n, batch),
    name,
    initial,
    gender,
    dateOfBirth,
    admissionDate: `${batch}-08-01`,
    rollNo: String(n).padStart(3, '0'),
    section: sectionOf(n),
    guardianName,
    guardianRelation: 'Father',
    phone: `984${batch - BATCH_YEAR}0${branch === 'CSE' ? '1' : '2'}${String(n).padStart(4, '0')}`,
    email: `${name.toLowerCase().replace(/ /g, '.')}@example.com`,
    ...(CLASS_SIZE > 0 ? { details: personalDetails(batch, branch, n) } : {}),
  });

/** The serial number a department's named students of a year end at. */
const NAMED: Record<BranchCode, number> = { CSE: 6, ECE: 4 };

/** The students a batch's class is filled up with, from the serial after the named ones to CLASS_SIZE. */
const classmatesOf = (batch: number): StudentData[] =>
  (['CSE', 'ECE'] as const).flatMap((branch) =>
    Array.from({ length: Math.max(0, CLASS_SIZE - NAMED[branch]) }, (_, i): StudentData => {
      const n = NAMED[branch] + 1 + i;
      const c = classmate(batch, branch, n);
      return { ...studentOfBatch(batch)(branch, n, c.name, c.initial, c.gender, c.dateOfBirth, c.guardianName), guardianRelation: c.guardianRelation, classmate: true };
    }),
  );

const s22 = studentOfBatch(2022);
const s23 = studentOfBatch(2023);
const s24 = studentOfBatch(2024);
const s25 = studentOfBatch(2025);

/**
 * Batch 2022's students: the data set of the module specs. First the ones with a story of their own, then the rest of the
 * class. Entered out of alphabetical order on purpose (in every batch), so numbering by name is a real check.
 */
export const STUDENTS: readonly StudentData[] = [
  s22('CSE', 1, 'Karthik Raja', 'S', 'Male', '2004-03-14', 'Sundaram'),
  s22('CSE', 2, 'Anitha Devi', 'R', 'Female', '2004-07-22', 'Ramesh'),
  s22('CSE', 3, 'Bharath Kumar', 'M', 'Male', '2004-01-09', 'Murugan'),
  s22('CSE', 4, 'Divya Lakshmi', 'P', 'Female', '2004-11-30', 'Palani'),
  s22('CSE', 5, 'Arun Prasad', 'K', 'Male', '2004-05-18', 'Kannan'),
  s22('CSE', 6, 'Meena Kumari', 'S', 'Female', '2004-09-03', 'Selvam'),
  s22('ECE', 1, 'Suresh Babu', 'V', 'Male', '2004-02-11', 'Velu'),
  s22('ECE', 2, 'Priya Dharshini', 'A', 'Female', '2004-06-25', 'Arumugam'),
  s22('ECE', 3, 'Naveen Kumar', 'T', 'Male', '2004-12-05', 'Thangaraj'),
  s22('ECE', 4, 'Gayathri Devi', 'L', 'Female', '2004-08-19', 'Loganathan'),
  ...classmatesOf(2022),
];

/** A throw-away student for the add, photo and delete tests. */
export const TEMPORARY_STUDENT: StudentData = {
  ...(STUDENTS[0] as StudentData),
  admissionNo: 'TMP-E2E-001',
  name: 'Temporary Student',
  rollNo: '999',
  email: 'temporary.student@example.com',
};

/**
 * Every detail of a student that only users with Full access to Students may see (SU-03-R8), by the form's field name, with
 * a made-up value for the throw-away student.
 */
export const PRIVATE_STUDENT_DETAILS: Readonly<Record<string, string>> = {
  guardianName: 'Private Guardian',
  guardianRelation: 'Guardian',
  doorNoStreet: '99, Private Street',
  townTaluk: 'Private Town',
  cityDistrict: 'Private District',
  state: 'Private State',
  country: 'Private Country',
  pinCode: '600099',
  phone: '9000000099',
  email: 'private.student@example.com',
  aadhaarNo: '000011112222',
  nameInAadhaar: 'Private Aadhaar Name',
  emisNo: 'EMIS-PRIVATE-1',
  umisNo: 'UMIS-PRIVATE-1',
  nadAbcId: 'ABC-PRIVATE-1',
};

/** The students of the batches that join after batch 2022, one class of the same size each year. */
const JUNIORS: readonly StudentData[] = [
  s23('CSE', 1, 'Hari Prakash', 'G', 'Male', '2005-02-17', 'Ganesan'),
  s23('CSE', 2, 'Kavya Shree', 'N', 'Female', '2005-08-05', 'Natarajan'),
  s23('CSE', 3, 'Dinesh Kumar', 'B', 'Male', '2005-04-21', 'Balu'),
  s23('CSE', 4, 'Abinaya Sri', 'K', 'Female', '2005-10-12', 'Kumaravel'),
  s23('CSE', 5, 'Manoj Prabhu', 'E', 'Male', '2005-01-28', 'Elango'),
  s23('CSE', 6, 'Swathi Priya', 'D', 'Female', '2005-06-09', 'Devaraj'),
  s23('ECE', 1, 'Vignesh Waran', 'R', 'Male', '2005-03-30', 'Rajendran'),
  s23('ECE', 2, 'Janani Selvi', 'M', 'Female', '2005-07-14', 'Mani'),
  s23('ECE', 3, 'Balaji Krishnan', 'S', 'Male', '2005-12-01', 'Subramani'),
  s23('ECE', 4, 'Nithya Kala', 'P', 'Female', '2005-09-23', 'Perumal'),

  s24('CSE', 1, 'Praveen Raj', 'C', 'Male', '2006-05-11', 'Chandran'),
  s24('CSE', 2, 'Deepika Rani', 'A', 'Female', '2006-02-26', 'Anbu'),
  s24('CSE', 3, 'Gokul Nath', 'V', 'Male', '2006-11-08', 'Varadhan'),
  s24('CSE', 4, 'Ishwarya Lakshmi', 'T', 'Female', '2006-07-19', 'Thirumalai'),
  s24('CSE', 5, 'Surya Narayanan', 'J', 'Male', '2006-01-03', 'Jayaraman'),
  s24('CSE', 6, 'Monisha Devi', 'S', 'Female', '2006-09-27', 'Sivakumar'),
  s24('ECE', 1, 'Akash Selvan', 'K', 'Male', '2006-04-15', 'Kumaresan'),
  s24('ECE', 2, 'Revathi Sri', 'N', 'Female', '2006-08-30', 'Nagarajan'),
  s24('ECE', 3, 'Mukesh Babu', 'L', 'Male', '2006-03-22', 'Lakshmanan'),
  s24('ECE', 4, 'Yamini Priya', 'G', 'Female', '2006-10-06', 'Govindan'),

  s25('CSE', 1, 'Naresh Kannan', 'P', 'Male', '2007-04-02', 'Pandian'),
  s25('CSE', 2, 'Bhavani Shree', 'R', 'Female', '2007-08-16', 'Ravi'),
  s25('CSE', 3, 'Tamil Selvan', 'M', 'Male', '2007-12-24', 'Muthu'),
  s25('CSE', 4, 'Keerthana Devi', 'S', 'Female', '2007-06-13', 'Shankar'),
  s25('CSE', 5, 'Rohit Krishna', 'A', 'Male', '2007-03-05', 'Arul'),
  s25('CSE', 6, 'Oviya Sri', 'K', 'Female', '2007-10-20', 'Kathir'),
  s25('ECE', 1, 'Lokesh Waran', 'D', 'Male', '2007-01-18', 'Dhanapal'),
  s25('ECE', 2, 'Harini Priya', 'E', 'Female', '2007-05-29', 'Ezhil'),
  s25('ECE', 3, 'Sanjay Vel', 'B', 'Male', '2007-11-11', 'Baskar'),
  s25('ECE', 4, 'Preethi Lakshmi', 'N', 'Female', '2007-09-07', 'Nagaraj'),
  ...[2023, 2024, 2025].flatMap(classmatesOf),
];

/** The serial number of batch 2022's lateral entry student: the next one after the class admitted to the first year. */
export const LATERAL_SERIAL = Math.max(NAMED.CSE, CLASS_SIZE) + 1;

/**
 * Lateral entry: a diploma holder admitted straight to the second year. He joins in the year batch 2023 is admitted, but
 * belongs to the class he sits with, batch 2022, from its semester 3 on (owner, 2026-12-24). Part of the data set once a
 * second batch is.
 */
export const LATERAL_STUDENTS: readonly StudentData[] = hasBatch(BATCH_YEAR + 1)
  ? [{ ...s22('CSE', LATERAL_SERIAL, 'Vasanth Kumar', 'H', 'Male', '2004-04-27', 'Hariharan'), admissionDate: `${BATCH_YEAR + 1}-08-01`, lateralFrom: 3 }]
  : [];

/** A student who stops for a year after finishing a semester and comes back with the junior batch. */
export interface BreakData {
  student: StudentData;
  /** The semester (of the batch the student leaves) the break starts from: the first one not studied. */
  breakFrom: number;
  toBatch: number;
  /** The semester (of the junior batch) the student rejoins in. */
  rejoinSemester: number;
}

/**
 * Break and rejoin: Manoj Prabhu passes his first year with batch 2023, is away for a year, and rejoins with batch 2024
 * when it starts its second year, so he studies semester 3 onwards with the junior batch (owner, 2026-12-24). He keeps his
 * register number. Part of the data set once batches 2023 and 2024 both are.
 */
export const BREAKS: readonly BreakData[] = hasBatch(BATCH_YEAR + 2)
  ? [{ student: JUNIORS.find((s) => s.admissionNo === admissionNoOf('CSE', 5, 2023)) as StudentData, breakFrom: 3, toBatch: 2024, rejoinSemester: 3 }]
  : [];

/** Everyone in the data set: every batch in it (EMS_BATCHES), and the lateral entry students. */
export const ALL_STUDENTS: readonly StudentData[] = [...STUDENTS, ...JUNIORS.filter((s) => BATCH_YEARS.includes(s.batch)), ...LATERAL_STUDENTS];

const byAdmissionNo = new Map(ALL_STUDENTS.map((s) => [s.admissionNo, s]));
export const studentByAdmissionNo = (admissionNo: string): StudentData => {
  const found = byAdmissionNo.get(admissionNo);
  if (!found) throw new Error(`No student ${admissionNo} in the data set`);
  return found;
};

/**
 * The students whose own pages are opened (their form, application, marks, grade sheet): everyone with a story of their own,
 * and of each full class every 25th student, as someone checking the work would take samples. The lists, sheets and rolls
 * are always checked for the whole class.
 */
export const isSampled = (s: StudentData): boolean => s.classmate !== true || Number(s.rollNo) % 25 === 0;

/** The students a batch's branch admitted to its first year (batch 2022 unless another is given). */
export const studentsOf = (branch: BranchCode, batch: number = BATCH_YEAR): StudentData[] =>
  ALL_STUDENTS.filter((s) => s.branch === branch && s.batch === batch && s.lateralFrom === undefined);

/**
 * Who sits in a batch's class in a semester: those admitted to it, the lateral entry students once they have joined,
 * without a student on a break, and with one who rejoined from the batch above.
 */
export function classOf(branch: BranchCode, batch: number, semester: number): StudentData[] {
  return remember(classes, `${branch} ${batch} ${semester}`, () => {
    const left = new Set(BREAKS.filter((b) => semester >= b.breakFrom).map((b) => b.student.admissionNo));
    return [
      ...studentsOf(branch, batch).filter((s) => !left.has(s.admissionNo)),
      ...LATERAL_STUDENTS.filter((s) => s.branch === branch && s.batch === batch && semester >= (s.lateralFrom as number)),
      ...BREAKS.filter((b) => b.student.branch === branch && b.toBatch === batch && semester >= b.rejoinSemester).map((b) => b.student),
    ];
  });
}
const classes = new Map<string, StudentData[]>();

/**
 * The most students a batch's class has from a semester on. Some screens count a past exam's class from the students as
 * they are today, so someone who joined later is counted there too.
 */
export const largestClassFrom = (branch: BranchCode, batch: number, semester: number): number =>
  Math.max(...Array.from({ length: Math.max(1, PROGRAMME_SEMESTERS - semester + 1) }, (_, i) => classOf(branch, batch, semester + i).length));

/** The break a student takes, if any. */
export const breakOf = (admissionNo: string): BreakData | undefined => BREAKS.find((b) => b.student.admissionNo === admissionNo);

/** The batch a student sits with at an exam: the one they were admitted to, or the junior batch once they rejoined. */
export function batchAt(student: StudentData, exam: number): number {
  const gap = breakOf(student.admissionNo);
  return gap && exam >= examOfSemester(gap.toBatch, gap.rejoinSemester) ? gap.toBatch : student.batch;
}

/** The semester a student is in at an exam. */
export const studentSemester = (student: StudentData, exam: number): number => batchSemester(batchAt(student, exam), exam);

/** The exam a student writes a semester's subjects in for the first time. */
export function firstExamOf(student: StudentData, semester: number): number {
  const gap = breakOf(student.admissionNo);
  return examOfSemester(gap && semester >= gap.rejoinSemester ? gap.toBatch : student.batch, semester);
}

/** The app numbers each mode of admission from its own range: regular students from 001, lateral entry from 301. */
export const FIRST_LATERAL_SERIAL = 301;

/**
 * The register number each student should end up with. Regular students are numbered in name order within their batch and
 * branch; lateral entry students the same way from their own range. A student who rejoins keeps the number.
 */
export function expectedRegisterNo(s: StudentData): string {
  const lateral = s.lateralFrom !== undefined;
  const ordered = remember(numberingOrders, `${s.branch} ${s.batch} ${lateral}`, () => {
    const numberedWith = lateral ? LATERAL_STUDENTS.filter((x) => x.branch === s.branch && x.batch === s.batch) : studentsOf(s.branch, s.batch);
    return numberedWith.sort((a, b) => byText(a.name, b.name) || byText(a.admissionNo, b.admissionNo)).map((x) => x.admissionNo);
  });
  const serial = (lateral ? FIRST_LATERAL_SERIAL : 1) + ordered.indexOf(s.admissionNo);
  return `${INSTITUTION_CODE}${yearDigits(s.batch)}${BRANCH_CODE[s.branch]}${String(serial).padStart(3, '0')}`;
}
const numberingOrders = new Map<string, string[]>();
