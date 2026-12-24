import { ExamCycleData, cycleOfSemester } from '../setup/exam-settings.data';
import { EXAM_HALLS } from '../setup/exam-halls.data';
import { HOLIDAYS } from '../setup/holidays.data';
import { StaffData, staffByCode } from '../setup/staff.data';
import type { SubjectData } from '../setup/subjects.data';
import { SessionCode, examStartDate, timetableOf } from './exam-timetable.data';

/**
 * Duty Allotments and Claims (EP-11): who is on which exam duty at each date and session, and what each person can
 * claim for it. The app works the claims out from the allotments and the remuneration rates (Setup > Institution
 * Settings > Remuneration rates); only the allotments are stored.
 *
 * Owner's choice (2026-12-24): the spec adds, checks and deletes its OWN duties only; batch 2022's data set keeps no
 * duties and the full flow does not allot any. It works in semester 7's end-semester cycle (written papers, so a
 * per-script duty has a real subject), in the first days of that exam.
 */
export const SPEC_SEMESTER = 7;
export const SPEC_CYCLE: ExamCycleData = cycleOfSemester(SPEC_SEMESTER);
/** Another cycle, to show the duties stay in their own (EP-11-R6) and to try the same person there (EP-11-R1). */
export const OTHER_CYCLE: ExamCycleData = cycleOfSemester(SPEC_SEMESTER + 1);

/* ---------- remuneration rates ---------- */

export type RateField = 'claimHalfDay' | 'claimFullDay' | 'claimPerUnit' | 'daHalfDay' | 'daFullDay';

/** The column labels of the remuneration rates table (each input is labelled "<duty>: <column>"). */
export const RATE_COLUMN: Record<RateField, string> = {
  claimHalfDay: 'Claim, half day',
  claimFullDay: 'Claim, full day',
  claimPerUnit: 'Rate, per unit',
  daHalfDay: 'D.A., half day',
  daFullDay: 'D.A., full day',
};
export const RATE_FIELDS = Object.keys(RATE_COLUMN) as RateField[];

export type RateAmounts = Record<RateField, number | null>;

export interface DutyRateData {
  /** The duty as the seeded remuneration rate names it. */
  duty: string;
  /** Paid per half / full day, or per unit (script, batch, scheme, paper). */
  paid: 'DAY' | 'UNIT';
  /** Every amount the row can hold; null = left empty. */
  amounts: RateAmounts;
}

export const HALL_SUPERINTENDENT = 'Exam Hall Superintendent';
export const SQUAD = 'Squad';
/** Paid per script, so it needs a quantity. */
export const DUMMY_NUMBERING = 'Dummy Numbering';
/** Left without any rate on purpose (EP-11-R4). */
export const CAMP_OFFICER = 'Camp Officer';

/**
 * The rates the spec's claims are worked out from. The spec sets exactly these on the four rows before it starts and puts
 * back what was there afterwards (the college enters its own amounts; nothing is pre-filled).
 *  - Exam Hall Superintendent: a per-day duty with half-day AND full-day rates (claim and D.A.);
 *  - Squad: a per-day duty with half-day rates only, so a full day is paid twice the half-day rate;
 *  - Dummy Numbering: per script; no D.A.;
 *  - Camp Officer: no rate at all.
 */
export const SPEC_RATES: readonly DutyRateData[] = [
  { duty: HALL_SUPERINTENDENT, paid: 'DAY', amounts: { claimHalfDay: 250, claimFullDay: 450, claimPerUnit: null, daHalfDay: 100, daFullDay: 180 } },
  { duty: SQUAD, paid: 'DAY', amounts: { claimHalfDay: 300, claimFullDay: null, claimPerUnit: null, daHalfDay: 120, daFullDay: null } },
  { duty: DUMMY_NUMBERING, paid: 'UNIT', amounts: { claimHalfDay: null, claimFullDay: null, claimPerUnit: 2.5, daHalfDay: null, daFullDay: null } },
  { duty: CAMP_OFFICER, paid: 'DAY', amounts: { claimHalfDay: null, claimFullDay: null, claimPerUnit: null, daHalfDay: null, daFullDay: null } },
];

/** The amounts a row can take: a per-day duty has no per-unit rate, a per-unit duty no day rates (the rest are disabled). */
export const editableFields = (rate: Pick<DutyRateData, 'paid'>): RateField[] =>
  RATE_FIELDS.filter((f) => (rate.paid === 'DAY' ? f !== 'claimPerUnit' : f !== 'claimHalfDay' && f !== 'claimFullDay'));

export const rateOf = (duty: string): DutyRateData => {
  const rate = SPEC_RATES.find((r) => r.duty === duty);
  if (!rate) throw new Error(`No rate for ${duty} in the data set`);
  return rate;
};

/* ---------- people, halls, dates ---------- */

export const RAMESH = staffByCode('STF001');
export const KAVITHA = staffByCode('STF002');
export const MURUGESAN = staffByCode('STF003');
export const VENKATESH = staffByCode('STF004');
export const LAKSHMI = staffByCode('EXT001');
/** Everybody the spec gives a duty to: any duty of theirs in the spec's date windows is the spec's own (a stray). */
export const SPEC_STAFF: readonly StaffData[] = [RAMESH, KAVITHA, MURUGESAN, VENKATESH, LAKSHMI];

export const HALL_1 = EXAM_HALLS[0]!.name;
export const HALL_2 = EXAM_HALLS[1]!.name;
export const HALL_3 = EXAM_HALLS[2]!.name;

const addDays = (date: string, days: number) => new Date(new Date(`${date}T00:00:00Z`).getTime() + days * 86_400_000).toISOString().slice(0, 10);

/** The first three days of semester 7's exam (a Monday, Tuesday and Wednesday). */
export const DAY_1 = examStartDate(SPEC_SEMESTER);
export const DAY_2 = addDays(DAY_1, 1);
export const DAY_3 = addDays(DAY_1, 2);
/** The day of the add / edit / delete test, so it never meets the claim duties. */
export const DAY_4 = addDays(DAY_1, 3);

/** The first written (theory) paper of CSE's semester-7 exam: the scripts the dummy-numbering duty is counted on. */
export const NUMBERED_SUBJECT: SubjectData = timetableOf('CSE', SPEC_SEMESTER).find((e) => e.written && !e.arrear)!.subject;

/** dd-mm-yyyy, the way the list and the claim sheet show a date. */
export const shownDate = (iso: string): string => iso.split('-').reverse().join('-');
export const SESSION_SHOWN: Record<SessionCode, string> = { FORENOON: 'FN', AFTERNOON: 'AN' };

/** The label the Staff member list gives a person: "Name, Designation (Institution)". */
export const staffOptionLabel = (s: StaffData): string => `${s.name}${s.designation ? `, ${s.designation}` : ''}${s.institution ? ` (${s.institution})` : ''}`;
/** The label the Subject list gives a subject: "Code · Name". */
export const subjectOptionLabel = (s: SubjectData): string => `${s.code} · ${s.name}`;

/* ---------- the spec's duties ---------- */

export interface DutyData {
  staff: StaffData;
  duty: string;
  date: string;
  session: SessionCode;
  /** Hall name, or '' for a duty not tied to one hall. */
  hall: string;
  subject: SubjectData | null;
  quantity: number | null;
}

const duty = (d: Partial<DutyData> & Pick<DutyData, 'staff' | 'duty' | 'date' | 'session'>): DutyData => ({ hall: '', subject: null, quantity: null, ...d });

/** The add / edit / delete test: one hall superintendent duty, then moved to the afternoon and another hall. */
export const TEMPORARY_DUTY = duty({ staff: VENKATESH, duty: HALL_SUPERINTENDENT, date: DAY_4, session: 'FORENOON', hall: HALL_1 });
export const TEMPORARY_DUTY_EDITED: DutyData = { ...TEMPORARY_DUTY, session: 'AFTERNOON', hall: HALL_3 };

/** The duties the claims are worked out from (EP-11-R3, R4, R6). The first is also the one the R1 refusal runs against. */
export const CLAIM_DUTIES: readonly DutyData[] = [
  // Hall superintendent both sessions of day 1 (full-day rate), forenoon only on day 2 (half-day rate).
  duty({ staff: KAVITHA, duty: HALL_SUPERINTENDENT, date: DAY_1, session: 'FORENOON', hall: HALL_1 }),
  duty({ staff: KAVITHA, duty: HALL_SUPERINTENDENT, date: DAY_1, session: 'AFTERNOON', hall: HALL_1 }),
  duty({ staff: KAVITHA, duty: HALL_SUPERINTENDENT, date: DAY_2, session: 'FORENOON', hall: HALL_2 }),
  // The external member on the squad: both sessions of day 1 (no full-day rate: twice the half day), afternoon of day 2.
  duty({ staff: LAKSHMI, duty: SQUAD, date: DAY_1, session: 'FORENOON' }),
  duty({ staff: LAKSHMI, duty: SQUAD, date: DAY_1, session: 'AFTERNOON' }),
  duty({ staff: LAKSHMI, duty: SQUAD, date: DAY_2, session: 'AFTERNOON' }),
  // 120 scripts of the first paper given dummy numbers.
  duty({ staff: VENKATESH, duty: DUMMY_NUMBERING, date: DAY_3, session: 'AFTERNOON', subject: NUMBERED_SUBJECT, quantity: 120 }),
  // A duty with no rate.
  duty({ staff: RAMESH, duty: CAMP_OFFICER, date: DAY_3, session: 'FORENOON' }),
];

/** The R1 refusal: Mrs. S. Kavitha already supervises a hall on day 1 forenoon, so she cannot also be on the squad then. */
export const CLASHING_DUTY = duty({ staff: KAVITHA, duty: SQUAD, date: DAY_1, session: 'FORENOON' });

/** A per-unit duty left without a quantity (EP-11-R3). */
export const NO_QUANTITY_DUTY = duty({ staff: MURUGESAN, duty: DUMMY_NUMBERING, date: DAY_2, session: 'FORENOON', subject: NUMBERED_SUBJECT });

/* ---------- ranges of dates (EP-11-R2) ---------- */

const fullDayHolidays = new Set(HOLIDAYS.filter((h) => h.fullDay).map((h) => h.date));
const isSunday = (d: string) => new Date(`${d}T00:00:00Z`).getUTCDay() === 0;

/** Every day from one date to another. */
export const daysFrom = (from: string, to: string): string[] => {
  const out: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
};

/** The days of a range a duty is allotted on: every day but Sundays and full-day holidays (Saturdays are working days). */
export const workingDaysOf = (from: string, to: string): string[] => daysFrom(from, to).filter((d) => !isSunday(d) && !fullDayHolidays.has(d));

/**
 * The only full-day holidays in the data set are those of 2026 (Holidays module), so the range tests use them, in the same
 * cycle. Thursday 1 Oct to Monday 5 Oct 2026 holds Gandhi Jayanthi (Friday 2nd) and a Sunday (4th).
 */
export const RANGE = { from: '2026-10-01', to: '2026-10-05' } as const;
export const RANGE_DUTY = duty({ staff: MURUGESAN, duty: HALL_SUPERINTENDENT, date: RANGE.from, session: 'FORENOON', hall: HALL_2 });
/** Sunday 18 Oct and Monday 19 Oct 2026 (Ayudha Pooja): not one working day. */
export const NO_WORKING_DAY_RANGE = { from: '2026-10-18', to: '2026-10-19' } as const;
/** A range given back to front. */
export const REVERSED_RANGE = { from: '2026-10-05', to: '2026-10-01' } as const;

/** The windows the spec allots in: a duty of one of its people in these is its own. */
export const SPEC_WINDOWS: readonly { from: string; to: string }[] = [
  { from: DAY_1, to: DAY_4 },
  { from: RANGE.from, to: NO_WORKING_DAY_RANGE.to },
];

/* ---------- the app's wording ---------- */

export const DUTY_TEXT = {
  deletePrompt: 'Delete this duty?',
  clash: 'This person already has a duty in that date and session.',
  clashEveryDay: 'This person already has a duty in that session on every one of those days.',
  noWorkingDay: 'Every day in that range is a Sunday or a holiday.',
  reversedRange: 'The last date cannot come before the first',
  quantityTooSmall: 'The quantity must be at least 1',
  needsQuantity: (duty: string) => `${duty} is paid per unit, so enter the quantity.`,
  rangeAdded: (n: number) => `${n} day(s) added.`,
  missingRate: (duties: string) => `Rate not set for ${duties}; those duties count as zero.`,
  noDuty: 'No duty has been allotted yet. Choose New to add one.',
  noMatch: 'No duties match these filters.',
} as const;

/* ---------- claims, worked out from the confirmed rules (not from the app) ---------- */

const round2 = (n: number) => Math.round(n * 100) / 100;

export interface ClaimLineData {
  date: string;
  sessions: SessionCode[];
  duty: string;
  hall: string;
  subjectCode: string;
  quantity: number | null;
  claim: number;
  allowance: number;
}

export interface ExpectedClaim {
  staff: StaffData;
  lines: ClaimLineData[];
  claim: number;
  allowance: number;
  total: number;
  /** True when one of the person's duties has no rate (EP-11-R4). */
  missingRate: boolean;
}

/**
 * EP-11-R3 / R4 for one person, duty and date:
 *  - per-day duty: one session = the half-day rate; both sessions = the full-day rate, or twice the half-day rate when
 *    there is no full-day rate. The D.A. follows the same half / full day rule;
 *  - per-unit duty: quantity x the per-unit rate (D.A. as above);
 *  - no rate: zero, and the duty is reported as missing a rate.
 */
function lineOf(items: readonly DutyData[]): { line: ClaimLineData; missing: boolean } {
  const first = items[0]!;
  const { paid, amounts } = rateOf(first.duty);
  const sessions = (['FORENOON', 'AFTERNOON'] as const).filter((s) => items.some((i) => i.session === s));
  const fullDay = sessions.length === 2;
  const dayAmount = (half: number | null, full: number | null): number | null => {
    if (!fullDay) return half;
    if (full !== null) return full;
    return half === null ? null : half * 2;
  };
  const quantity = items.reduce((n, i) => n + (i.quantity ?? 0), 0);
  const claim = paid === 'UNIT' ? (amounts.claimPerUnit === null ? null : amounts.claimPerUnit * quantity) : dayAmount(amounts.claimHalfDay, amounts.claimFullDay);
  const allowance = dayAmount(amounts.daHalfDay, amounts.daFullDay) ?? 0;
  const join = (values: string[]) => [...new Set(values.filter(Boolean))].join(', ');
  return {
    line: {
      date: first.date,
      sessions,
      duty: first.duty,
      hall: join(items.map((i) => i.hall)),
      subjectCode: join(items.map((i) => i.subject?.code ?? '')),
      quantity: paid === 'UNIT' ? quantity : null,
      claim: round2(claim ?? 0),
      allowance: round2(allowance),
    },
    missing: claim === null,
  };
}

/** What each person can claim for the duties, one line per duty and date, with totals and a grand total (EP-11-R6). */
export function expectedClaims(duties: readonly DutyData[]): { claims: ExpectedClaim[]; grandTotal: number; missingRates: string[] } {
  const groups = new Map<string, DutyData[]>();
  for (const d of duties) {
    const key = `${d.staff.code}|${d.duty}|${d.date}`;
    groups.set(key, [...(groups.get(key) ?? []), d]);
  }
  const byStaff = new Map<string, ExpectedClaim>();
  const missingRates = new Set<string>();
  for (const items of groups.values()) {
    const { line, missing } = lineOf(items);
    if (missing) missingRates.add(line.duty);
    const staff = items[0]!.staff;
    const person = byStaff.get(staff.code) ?? { staff, lines: [], claim: 0, allowance: 0, total: 0, missingRate: false };
    person.lines.push(line);
    person.missingRate ||= missing;
    byStaff.set(staff.code, person);
  }
  const claims = [...byStaff.values()].map((p) => {
    const claim = round2(p.lines.reduce((n, l) => n + l.claim, 0));
    const allowance = round2(p.lines.reduce((n, l) => n + l.allowance, 0));
    return { ...p, claim, allowance, total: round2(claim + allowance) };
  });
  return { claims, grandTotal: round2(claims.reduce((n, c) => n + c.total, 0)), missingRates: [...missingRates].sort() };
}

export const claimOf = (staff: StaffData): ExpectedClaim => {
  const found = expectedClaims(CLAIM_DUTIES).claims.find((c) => c.staff.code === staff.code);
  if (!found) throw new Error(`${staff.name} has no claim duty in the data set`);
  return found;
};

/** Money as the Claims view and the claim sheet show it: Indian grouping, two decimals (1260 -> "1,260.00"). */
export const money = (n: number): string => n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/**
 * A claim sheet line the way it is printed, with the columns the rule names (EP-11-R6): Date, Duty, Hall, Sub. code,
 * Qty, Claim, D.A. (S.No and Session are left out: the rule does not say how sessions are written.)
 */
export const printedLine = (l: ClaimLineData): string[] => [
  shownDate(l.date),
  l.duty,
  l.hall,
  l.subjectCode,
  l.quantity === null ? '' : String(l.quantity),
  money(l.claim),
  money(l.allowance),
];
