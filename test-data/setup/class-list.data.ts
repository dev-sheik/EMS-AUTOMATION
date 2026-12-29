import { BATCH_YEAR } from '../../config';
import type { BranchCode } from './programmes-branches.data';

/**
 * The rest of a class. The students with a story of their own (an arrear, a transfer, a year's break ...) are written out by
 * name in students.data.ts; a real department admits 100 a year, so the others are made up here: every one a different
 * person, the same on every run. Nobody here is real: the e-mail addresses end in example.com, and the Aadhaar number is
 * left empty because any 12 digits could be somebody's.
 */

export type Gender = 'Male' | 'Female';

/** What the college knows about a student besides the academic record. */
export interface PersonalDetails {
  bloodGroup: string;
  nationality: string;
  medium: 'Tamil medium' | 'Other medium';
  doorNoStreet: string;
  townTaluk: string;
  cityDistrict: string;
  state: string;
  country: string;
  pinCode: string;
  boardingStatus: 'Day scholar' | 'Hosteller';
  admissionQuota: 'Management' | 'Government (merit)';
}

/** A made-up student: what the app keeps besides the numbers the college gives (admission, roll, register number). */
export interface Classmate {
  name: string;
  initial: string;
  gender: Gender;
  /** yyyy-mm-dd */
  dateOfBirth: string;
  guardianName: string;
  guardianRelation: string;
}

/* 50 first names each: a class of 100 has 50 men and 50 women, so no first name comes twice in a class. */
const FIRST_NAMES: Record<Gender, readonly string[]> = {
  Male: [
    'Aakash', 'Ashwin', 'Arjun', 'Barath', 'Boopathi', 'Chandru', 'Daniel', 'Deepak', 'Dhanush', 'Elavarasan',
    'Ganesh', 'Gowtham', 'Guhan', 'Harish', 'Irfan', 'Jagadeesh', 'Jeeva', 'Joel', 'Kabilan', 'Kamalesh',
    'Kavin', 'Kishore', 'Logesh', 'Madhan', 'Muthu', 'Nandha', 'Nirmal', 'Pradeep', 'Pranav', 'Prasanna',
    'Raghul', 'Ranjith', 'Rishi', 'Sakthivel', 'Santhosh', 'Saravanan', 'Sathish', 'Senthil', 'Shyam', 'Sridhar',
    'Sudharsan', 'Thilak', 'Udhaya', 'Vetri', 'Vijay', 'Vikram', 'Vinoth', 'Vishal', 'Yogesh', 'Yuvaraj',
  ],
  Female: [
    'Aarthi', 'Abirami', 'Aishwarya', 'Akila', 'Amudha', 'Anjali', 'Archana', 'Bhuvana', 'Brindha', 'Charulatha',
    'Deepa', 'Dharshana', 'Durga', 'Elakkiya', 'Geetha', 'Gomathi', 'Gowri', 'Hema', 'Indhu', 'Jayasri',
    'Jeevitha', 'Kalaivani', 'Kanimozhi', 'Karthika', 'Kiruthika', 'Kousalya', 'Lavanya', 'Madhumitha', 'Mahalakshmi', 'Malathi',
    'Mythili', 'Nandhini', 'Nivetha', 'Pavithra', 'Poornima', 'Priyanka', 'Ramya', 'Ranjani', 'Rithika', 'Sandhya',
    'Saranya', 'Shalini', 'Sneha', 'Sowmya', 'Subashini', 'Sujitha', 'Thenmozhi', 'Varsha', 'Vidhya', 'Yazhini',
  ],
};

/** No second name begins with another one, so no full name is part of a longer one (screens are searched by name). */
const SECOND_NAMES: Record<Gender, readonly string[]> = {
  Male: ['Kumar', 'Prakash', 'Krishnan', 'Murugan', 'Selvam', 'Chandran', 'Pandian', 'Kannan', 'Sekar', 'Mohan', 'Nathan'],
  Female: ['Devi', 'Priya', 'Shree', 'Lakshmi', 'Kumari', 'Rani', 'Selvi', 'Bharathi', 'Nila', 'Mathi', 'Sundari'],
};

const FATHERS: readonly string[] = [
  'Arumugam', 'Balakrishnan', 'Chinnasamy', 'Dharmaraj', 'Easwaran', 'Gopal', 'Ilango', 'Jeganathan', 'Karuppasamy', 'Lingam',
  'Manickam', 'Nallasamy', 'Palanisamy', 'Rangasamy', 'Subramaniam', 'Thangavel', 'Ulaganathan', 'Velusamy', 'Anandan', 'Boominathan',
  'Duraisamy', 'Ganapathy', 'Jayapal', 'Kandasamy', 'Loganathan', 'Marimuthu', 'Nagaraj', 'Ponnusamy', 'Ramasamy', 'Shanmugam',
  'Thirunavukkarasu', 'Venkatesan', 'Ayyappan', 'Chelladurai', 'Govindaraj', 'Kaliappan', 'Moorthy',
];
const MOTHERS: readonly string[] = ['Amutha', 'Chitra', 'Dhanalakshmi', 'Eswari', 'Jothi', 'Kamala', 'Latha', 'Maheswari', 'Parvathi', 'Rajeswari', 'Santhi', 'Usha', 'Vasantha'];

const STREETS: readonly string[] = [
  'Gandhi Street', 'Nehru Nagar', 'Anna Salai', 'Bharathi Street', 'Kamarajar Road', 'Temple Street', 'Station Road', 'Lake View Street', 'Market Road',
  'Periyar Nagar', 'School Street', 'Mill Road', 'Rajaji Street', 'Church Road', 'Garden Street', 'North Car Street', 'Railway Colony',
];
/** Towns with their district and the PIN code of the town's head post office. */
const TOWNS: readonly (readonly [town: string, district: string, pin: string])[] = [
  ['Karur', 'Karur', '639001'], ['Kulithalai', 'Karur', '639104'], ['Namakkal', 'Namakkal', '637001'], ['Rasipuram', 'Namakkal', '637408'],
  ['Salem', 'Salem', '636001'], ['Attur', 'Salem', '636102'], ['Erode', 'Erode', '638001'], ['Gobichettipalayam', 'Erode', '638452'],
  ['Tiruchirappalli', 'Tiruchirappalli', '620001'], ['Musiri', 'Tiruchirappalli', '621211'], ['Dindigul', 'Dindigul', '624001'], ['Palani', 'Dindigul', '624601'],
  ['Madurai', 'Madurai', '625001'], ['Thanjavur', 'Thanjavur', '613001'], ['Kumbakonam', 'Thanjavur', '612001'], ['Coimbatore', 'Coimbatore', '641001'],
  ['Pollachi', 'Coimbatore', '642001'], ['Tiruppur', 'Tiruppur', '641601'], ['Perambalur', 'Perambalur', '621212'],
];
const BLOOD_GROUPS: readonly string[] = ['O+', 'B+', 'A+', 'O+', 'B+', 'AB+', 'A+', 'O+', 'B+', 'O-', 'A+', 'B-'];

const pick = <T>(list: readonly T[], i: number): T => list[i % list.length] as T;

/** A student's place in the whole college (0, 1, 2 ...), whatever the class size: 200 numbers a year, CSE's before ECE's. */
const placeOf = (batch: number, branch: BranchCode, serial: number): number => (batch - BATCH_YEAR) * 200 + (branch === 'CSE' ? 0 : 100) + serial - 1;

/** The student with this serial number in a batch's department, for the serials nobody is written out by name for. */
export function classmate(batch: number, branch: BranchCode, serial: number): Classmate {
  const place = placeOf(batch, branch, serial);
  const gender: Gender = serial % 2 === 0 ? 'Female' : 'Male';
  // Each round through the 50 first names moves every one of them on to its next second name, so no full name repeats.
  const turn = Math.floor(place / 2);
  const first = turn % 50;
  const second = pick(SECOND_NAMES[gender], first * 4 + Math.floor(turn / 50));
  const born = new Date(Date.UTC(batch - 18, 0, 1 + ((place * 83 + 29) % 365)));
  const byMother = place % 11 === 7;
  const guardianName = byMother ? pick(MOTHERS, place * 5) : pick(FATHERS, place * 7 + 3);
  return {
    name: `${FIRST_NAMES[gender][first]} ${second}`,
    initial: guardianName.charAt(0),
    gender,
    dateOfBirth: born.toISOString().slice(0, 10),
    guardianName,
    guardianRelation: byMother ? 'Mother' : 'Father',
  };
}

/** Where a student lives, how they were admitted, and so on: every student of a full class has them. */
export function personalDetails(batch: number, branch: BranchCode, serial: number): PersonalDetails {
  const place = placeOf(batch, branch, serial);
  const [townTaluk, cityDistrict, pinCode] = pick(TOWNS, place * 7 + 2);
  return {
    bloodGroup: pick(BLOOD_GROUPS, place * 5 + 1),
    nationality: 'Indian',
    medium: place % 5 < 2 ? 'Tamil medium' : 'Other medium',
    doorNoStreet: `${1 + ((place * 13) % 180)}, ${pick(STREETS, place * 3)}`,
    townTaluk,
    cityDistrict,
    state: 'Tamil Nadu',
    country: 'India',
    pinCode,
    // Those from the college's own district come from home, most of the others stay in the hostel.
    boardingStatus: cityDistrict === 'Karur' || place % 3 === 0 ? 'Day scholar' : 'Hosteller',
    admissionQuota: place % 10 < 3 ? 'Management' : 'Government (merit)',
  };
}
