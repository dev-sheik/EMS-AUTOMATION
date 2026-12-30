import { PROGRAMME_SEMESTERS } from './batches.data';
import { BranchCode } from './programmes-branches.data';

export interface SubjectData {
  branch: BranchCode;
  semester: number;
  serial: number;
  code: string;
  name: string;
  type: 'Common' | 'Optional';
  /** Category label as shown on the form. */
  category: 'Theory' | 'Practical' | 'Project / viva voce';
  internalMax: number;
  internalMin: number;
  externalMax: number;
  externalMin: number;
  totalMax: number;
  totalMin: number;
  lecture: number;
  tutorial: number;
  practical: number;
  credits: number;
  /** Exam fee and arrear fee are required on the Subjects form and in the import. */
  examFee: number;
  arrearFee: number;
}

const theory = { category: 'Theory', internalMax: 40, internalMin: 20, externalMax: 60, externalMin: 30, totalMax: 100, totalMin: 50 , examFee: 150, arrearFee: 100 } as const;
const lab = { category: 'Practical', internalMax: 60, internalMin: 30, externalMax: 40, externalMin: 20, totalMax: 100, totalMin: 50 , examFee: 200, arrearFee: 150 } as const;

/** Project work and mini projects: marked like a theory paper, but in the "Project / viva voce" category. */
const project = { ...theory, category: 'Project / viva voce' } as const;

type Kind = 'theory' | 'lab' | 'project';
const KIND = { theory, lab, project } as const;

/**
 * One curriculum line. `ltpc` is the L-T-P-C credit code ("3-1-0-4"); `optional` marks an elective, which the app treats
 * as an improvement / additional course (not put on the nominal roll by "Auto"; a student adds it by hand).
 */
function line(branch: BranchCode, semester: number, serial: number, name: string, kind: Kind, ltpc: string, optional = false): SubjectData {
  const [lecture, tutorial, practical, credits] = ltpc.split('-').map(Number) as [number, number, number, number];
  const code = `${branch === 'CSE' ? 'CS' : 'EC'}${semester}${String(serial).padStart(3, '0')}`;
  return { branch, semester, serial, code, name, type: optional ? 'Optional' : 'Common', ...KIND[kind], lecture, tutorial, practical, credits };
}

/**
 * The whole four-year (8-semester) curriculum, as a real engineering college would run it. Every batch of the data set
 * studies it (each batch has its own copy of the subjects in the app, under the same codes): a common first year, core subjects and laboratories, electives from semester 5, a mini project in semester 6 and the project
 * work in semester 8. Codes are <branch><semester><serial> (CS7001 = CSE, semester 7, first subject).
 * The semester 7 and 8 codes are the ones the Staff data refers to; keep them.
 */
const CSE: SubjectData[] = [
  // Semester 1
  line('CSE', 1, 1, 'Professional English I', 'theory', '3-0-0-3'),
  line('CSE', 1, 2, 'Matrices and Calculus', 'theory', '3-1-0-4'),
  line('CSE', 1, 3, 'Engineering Physics', 'theory', '3-0-0-3'),
  line('CSE', 1, 4, 'Engineering Chemistry', 'theory', '3-0-0-3'),
  line('CSE', 1, 5, 'Problem Solving and Python Programming', 'theory', '3-0-0-3'),
  line('CSE', 1, 6, 'Problem Solving and Python Programming Laboratory', 'lab', '0-0-4-2'),
  line('CSE', 1, 7, 'Physics and Chemistry Laboratory', 'lab', '0-0-4-2'),
  // Semester 2
  line('CSE', 2, 1, 'Professional English II', 'theory', '2-0-0-2'),
  line('CSE', 2, 2, 'Statistics and Numerical Methods', 'theory', '3-1-0-4'),
  line('CSE', 2, 3, 'Physics for Information Science', 'theory', '3-0-0-3'),
  line('CSE', 2, 4, 'Basic Electrical and Electronics Engineering', 'theory', '3-0-0-3'),
  line('CSE', 2, 5, 'Engineering Graphics', 'theory', '2-0-4-4'),
  line('CSE', 2, 6, 'Programming in C', 'theory', '3-0-0-3'),
  line('CSE', 2, 7, 'Engineering Practices Laboratory', 'lab', '0-0-4-2'),
  line('CSE', 2, 8, 'Programming in C Laboratory', 'lab', '0-0-4-2'),
  // Semester 3
  line('CSE', 3, 1, 'Discrete Mathematics', 'theory', '3-1-0-4'),
  line('CSE', 3, 2, 'Digital Principles and Computer Organization', 'theory', '3-0-2-4'),
  line('CSE', 3, 3, 'Foundations of Data Science', 'theory', '3-0-0-3'),
  line('CSE', 3, 4, 'Data Structures', 'theory', '3-0-0-3'),
  line('CSE', 3, 5, 'Object Oriented Programming', 'theory', '3-0-0-3'),
  line('CSE', 3, 6, 'Data Structures Laboratory', 'lab', '0-0-3-1.5'),
  line('CSE', 3, 7, 'Object Oriented Programming Laboratory', 'lab', '0-0-3-1.5'),
  // Semester 4
  line('CSE', 4, 1, 'Theory of Computation', 'theory', '3-0-0-3'),
  line('CSE', 4, 2, 'Artificial Intelligence', 'theory', '3-0-2-4'),
  line('CSE', 4, 3, 'Database Management Systems', 'theory', '3-0-0-3'),
  line('CSE', 4, 4, 'Design and Analysis of Algorithms', 'theory', '3-0-2-4'),
  line('CSE', 4, 5, 'Operating Systems', 'theory', '3-0-0-3'),
  line('CSE', 4, 6, 'Environmental Sciences and Sustainability', 'theory', '2-0-0-2'),
  line('CSE', 4, 7, 'Database Management Systems Laboratory', 'lab', '0-0-3-1.5'),
  line('CSE', 4, 8, 'Operating Systems Laboratory', 'lab', '0-0-3-1.5'),
  // Semester 5
  line('CSE', 5, 1, 'Computer Networks', 'theory', '3-0-2-4'),
  line('CSE', 5, 2, 'Compiler Design', 'theory', '3-0-2-4'),
  line('CSE', 5, 3, 'Distributed Computing', 'theory', '3-0-0-3'),
  line('CSE', 5, 4, 'Full Stack Web Development', 'theory', '2-0-2-3', true),
  line('CSE', 5, 5, 'Data Warehousing', 'theory', '2-0-2-3', true),
  line('CSE', 5, 6, 'Computer Networks Laboratory', 'lab', '0-0-3-1.5'),
  // Semester 6
  line('CSE', 6, 1, 'Object Oriented Software Engineering', 'theory', '3-0-2-4'),
  line('CSE', 6, 2, 'Embedded Systems and IoT', 'theory', '3-0-2-4'),
  line('CSE', 6, 3, 'Big Data Analytics', 'theory', '2-0-2-3', true),
  line('CSE', 6, 4, 'Mobile Application Development', 'theory', '2-0-2-3', true),
  line('CSE', 6, 5, 'Renewable Energy Sources', 'theory', '3-0-0-3', true),
  line('CSE', 6, 6, 'Mini Project', 'project', '0-0-4-2'),
  // Semester 7 (codes used by the Staff data)
  line('CSE', 7, 1, 'Cloud Computing', 'theory', '3-0-0-3'),
  line('CSE', 7, 2, 'Machine Learning', 'theory', '3-0-0-3'),
  line('CSE', 7, 3, 'Cryptography and Network Security', 'theory', '3-0-0-3', true),
  line('CSE', 7, 4, 'Machine Learning Laboratory', 'lab', '0-0-4-2'),
  line('CSE', 7, 5, 'Human Values and Ethics', 'theory', '2-0-0-2'),
  line('CSE', 7, 6, 'Deep Learning', 'theory', '2-0-2-3', true),
  // Semester 8
  line('CSE', 8, 1, 'Project Work', 'project', '0-0-20-10'),
];

const ECE: SubjectData[] = [
  // Semester 1
  line('ECE', 1, 1, 'Professional English I', 'theory', '3-0-0-3'),
  line('ECE', 1, 2, 'Matrices and Calculus', 'theory', '3-1-0-4'),
  line('ECE', 1, 3, 'Engineering Physics', 'theory', '3-0-0-3'),
  line('ECE', 1, 4, 'Engineering Chemistry', 'theory', '3-0-0-3'),
  line('ECE', 1, 5, 'Problem Solving and Python Programming', 'theory', '3-0-0-3'),
  line('ECE', 1, 6, 'Problem Solving and Python Programming Laboratory', 'lab', '0-0-4-2'),
  line('ECE', 1, 7, 'Physics and Chemistry Laboratory', 'lab', '0-0-4-2'),
  // Semester 2
  line('ECE', 2, 1, 'Professional English II', 'theory', '2-0-0-2'),
  line('ECE', 2, 2, 'Statistics and Numerical Methods', 'theory', '3-1-0-4'),
  line('ECE', 2, 3, 'Physics for Electronics Engineering', 'theory', '3-0-0-3'),
  line('ECE', 2, 4, 'Electrical and Instrumentation Engineering', 'theory', '3-0-0-3'),
  line('ECE', 2, 5, 'Engineering Graphics', 'theory', '2-0-4-4'),
  line('ECE', 2, 6, 'Circuit Analysis', 'theory', '3-1-0-4'),
  line('ECE', 2, 7, 'Engineering Practices Laboratory', 'lab', '0-0-4-2'),
  line('ECE', 2, 8, 'Circuits Analysis Laboratory', 'lab', '0-0-4-2'),
  // Semester 3
  line('ECE', 3, 1, 'Random Processes and Linear Algebra', 'theory', '3-1-0-4'),
  line('ECE', 3, 2, 'C Programming and Data Structures', 'theory', '3-0-0-3'),
  line('ECE', 3, 3, 'Signals and Systems', 'theory', '3-1-0-4'),
  line('ECE', 3, 4, 'Electronic Devices and Circuits', 'theory', '3-0-0-3'),
  line('ECE', 3, 5, 'Control Systems', 'theory', '3-0-0-3'),
  line('ECE', 3, 6, 'Digital Systems Design', 'theory', '3-0-2-4'),
  line('ECE', 3, 7, 'Electronic Devices and Circuits Laboratory', 'lab', '0-0-3-1.5'),
  line('ECE', 3, 8, 'C Programming and Data Structures Laboratory', 'lab', '0-0-3-1.5'),
  // Semester 4
  line('ECE', 4, 1, 'Electromagnetic Fields', 'theory', '3-1-0-4'),
  line('ECE', 4, 2, 'Networks and Security', 'theory', '3-0-2-4'),
  line('ECE', 4, 3, 'Linear Integrated Circuits', 'theory', '3-0-0-3'),
  line('ECE', 4, 4, 'Digital Signal Processing', 'theory', '3-0-2-4'),
  line('ECE', 4, 5, 'Communication Systems', 'theory', '3-0-0-3'),
  line('ECE', 4, 6, 'Environmental Sciences and Sustainability', 'theory', '2-0-0-2'),
  line('ECE', 4, 7, 'Analog and Digital Circuits Laboratory', 'lab', '0-0-3-1.5'),
  // Semester 5
  line('ECE', 5, 1, 'Transmission Lines and RF Systems', 'theory', '3-0-2-4'),
  line('ECE', 5, 2, 'Antennas and Microwave Engineering', 'theory', '3-0-0-3'),
  line('ECE', 5, 3, 'Advanced Digital Signal Processing', 'theory', '2-0-2-3', true),
  line('ECE', 5, 4, 'Medical Electronics', 'theory', '2-0-2-3', true),
  line('ECE', 5, 5, 'Communication Systems Laboratory', 'lab', '0-0-3-1.5'),
  // Semester 6
  line('ECE', 6, 1, 'Embedded Systems and IoT Design', 'theory', '3-0-2-4'),
  line('ECE', 6, 2, 'Artificial Intelligence and Machine Learning', 'theory', '3-0-2-4'),
  line('ECE', 6, 3, 'Wireless Sensor Networks', 'theory', '2-0-2-3', true),
  line('ECE', 6, 4, 'Renewable Energy Sources', 'theory', '3-0-0-3', true),
  line('ECE', 6, 5, 'Embedded Laboratory', 'lab', '0-0-4-2'),
  line('ECE', 6, 6, 'Mini Project', 'project', '0-0-4-2'),
  // Semester 7 (codes used by the Staff data)
  line('ECE', 7, 1, 'VLSI Design', 'theory', '3-0-0-3'),
  line('ECE', 7, 2, 'Wireless Communication', 'theory', '3-0-0-3'),
  line('ECE', 7, 3, 'VLSI Laboratory', 'lab', '0-0-4-2'),
  line('ECE', 7, 4, 'Human Values and Ethics', 'theory', '2-0-0-2'),
  line('ECE', 7, 5, 'Optical Communication', 'theory', '2-0-2-3', true),
  // Semester 8
  line('ECE', 8, 1, 'Project Work', 'project', '0-0-20-10'),
];

/** Every subject of a batch, CSE first, each branch in semester and serial order. */
export const SUBJECTS: readonly SubjectData[] = [...CSE, ...ECE];

/** The number of semesters of the UG programme the batch is taken through. */
export const SEMESTERS = PROGRAMME_SEMESTERS;

export const subjectsOf = (branch: BranchCode): SubjectData[] => SUBJECTS.filter((s) => s.branch === branch);

export const subjectsOfSemester = (branch: BranchCode, semester: number): SubjectData[] =>
  subjectsOf(branch).filter((s) => s.semester === semester);

export const subjectByCode = (code: string): SubjectData => {
  const found = SUBJECTS.find((s) => s.code === code);
  if (!found) throw new Error(`No subject ${code} in the data set`);
  return found;
};

/** One course outcome: the programme outcomes it maps to and its Bloom's level (K1 to K6). */
export interface OutcomeData {
  poMapping: string;
  btLevel: string;
}

/** The outcomes given to a temporary copy of a subject. */
export const TEMPORARY_OUTCOMES: readonly [OutcomeData, OutcomeData, OutcomeData] = [
  { poMapping: 'PO1, PO2', btLevel: 'K2' },
  { poMapping: 'PO3', btLevel: 'K3' },
  { poMapping: 'PO5, PO12', btLevel: 'K4' },
];
