import { HOLIDAYS } from '../setup/holidays.data';
import { StaffData, staffByCode } from '../setup/staff.data';
import { SessionCode, examStartDate } from './exam-timetable.data';
import { SEATING_PLAN, practicalOnlySessions, seatingSessions } from './seating-plans.data';

/**
 * Duty Allotments and Claims (EP-11): who is on which exam duty at each date and session, and what each person can
 * claim for it. Claims are worked out by the app from the allotments and the remuneration rates (Setup > Institution
 * Settings > Remuneration rates); nothing is stored but the allotments.
 *
 * The data set staffs every session of a semester's end-semester exam the way a college does:
 *  - every written session: the Theory Chief Superintendent (Dr. A. Ramesh Kumar), and a hall superintendent for each
 *    hall of the seating plan (Dr. P. Murugesan and Mrs. S. Kavitha take turns, session by session);
 *  - the first written session: the external member, Dr. N. Lakshmi, on the squad;
 *  - every practical-only session: the Practical Chief Superintendent (Dr. A. Ramesh Kumar).
 * The rates of those duties are set by the college, so the data set fills them in when they are empty.
 */
export type RateField = 'claimHalfDay' | 'claimFullDay' | 'claimPerUnit' | 'daHalfDay' | 'daFullDay';

/** The column labels of the remuneration rates table (an input is labelled "<duty>: <column>"). */
export const RATE_COLUMN: Record<RateField, string> = {
  claimHalfDay: 'Claim, half day',
  claimFullDay: 'Claim, full day',
  claimPerUnit: 'Rate, per unit',
  daHalfDay: 'D.A., half day',
  daFullDay: 'D.A., full day',
};

export interface DutyRateData {
  /** The duty's label (the seeded remuneration rate). */
  duty: string;
  amounts: Partial<Record<RateField, number>>;
}

export const THEORY_CHIEF = 'Theory Chief Superintendent';
export const HALL_SUPERINTENDENT = 'Exam Hall Superintendent';
export const PRACTICAL_CHIEF = 'Practical Chief Superintendent';
export const SQUAD = 'Squad';
/** Used only by the temporary range test. */
export const RESERVE_HALL_SUPERINTENDENT = 'Reserve Hall Superintendent';
/** A duty paid per script, so it needs a quantity. */
export const PER_UNIT_DUTY = 'Dummy Numbering';

export const DUTY_RATES: readonly DutyRateData[] = [
  { duty: THEORY_CHIEF, amounts: { claimHalfDay: 400, claimFullDay: 750 } },
  { duty: HALL_SUPERINTENDENT, amounts: { claimHalfDay: 250, claimFullDay: 450 } },
  { duty: PRACTICAL_CHIEF, amounts: { claimHalfDay: 350, claimFullDay: 650 } },
  { duty: SQUAD, amounts: { claimHalfDay: 300, claimFullDay: 550, daHalfDay: 200, daFullDay: 400 } },
];

const rateOf = (duty: string): DutyRateData => {
  const rate = DUTY_RATES.find((r) => r.duty === duty);
  if (!rate) throw new Error(`No rate for ${duty} in the data set`);
  return rate;
};

export interface DutyData {
  examDate: string;
  session: SessionCode;
  duty: string;
  staff: StaffData;
  /** Hall name, or blank for a duty that is not in one hall. */
  hall: string;
}

export const CHIEF = staffByCode('STF001');
export const HALL_STAFF: readonly StaffData[] = [staffByCode('STF003'), staffByCode('STF002')];
export const SQUAD_MEMBER = staffByCode('EXT001');
/** Free on every exam day of the data set, so the temporary range test can use him. */
export const TEMPORARY_DUTY_STAFF = staffByCode('STF004');

/** The duties of a semester's exam, in date order (within a session: chief, halls, squad). */
export function dutiesOf(semester: number): DutyData[] {
  const duties: DutyData[] = [];
  seatingSessions(semester).forEach((s, i) => {
    duties.push({ examDate: s.date, session: s.session, duty: THEORY_CHIEF, staff: CHIEF, hall: '' });
    SEATING_PLAN.halls.forEach((hall, h) => {
      duties.push({ examDate: s.date, session: s.session, duty: HALL_SUPERINTENDENT, staff: HALL_STAFF[(i + h) % HALL_STAFF.length]!, hall });
    });
    if (i === 0) duties.push({ examDate: s.date, session: s.session, duty: SQUAD, staff: SQUAD_MEMBER, hall: '' });
  });
  for (const s of practicalOnlySessions(semester)) {
    duties.push({ examDate: s.date, session: s.session, duty: PRACTICAL_CHIEF, staff: CHIEF, hall: '' });
  }
  return duties.sort((a, b) => a.examDate.localeCompare(b.examDate) || a.session.localeCompare(b.session));
}

/** The label the Staff member list gives a person: "Name, Designation (Institution)". */
export const staffOptionLabel = (s: StaffData): string => `${s.name}${s.designation ? `, ${s.designation}` : ''}${s.institution ? ` (${s.institution})` : ''}`;

/* ---------- claims and abstract, worked out like the app (computeClaims, dutyAbstract) ---------- */

const round2 = (n: number) => Math.round(n * 100) / 100;

export interface ExpectedClaim {
  staff: StaffData;
  /** One line per duty and date. */
  lines: number;
  claim: number;
  allowance: number;
  total: number;
}

/**
 * What each person can claim: per duty and date, the half-day rate for one session, the full-day rate for both (twice
 * the half-day rate when no full-day rate is set); the allowance (D.A.) follows the same rule. Sorted by name.
 */
export function expectedClaims(duties: readonly DutyData[]): { claims: ExpectedClaim[]; grandTotal: number } {
  const groups = new Map<string, DutyData[]>();
  for (const d of duties) {
    const key = `${d.staff.code}|${d.duty}|${d.examDate}`;
    groups.set(key, [...(groups.get(key) ?? []), d]);
  }
  const byStaff = new Map<string, ExpectedClaim>();
  for (const items of groups.values()) {
    const first = items[0]!;
    const { amounts } = rateOf(first.duty);
    const both = new Set(items.map((i) => i.session)).size === 2;
    const day = (half?: number, full?: number) => (both ? (full ?? (half === undefined ? 0 : half * 2)) : (half ?? 0));
    const person = byStaff.get(first.staff.code) ?? { staff: first.staff, lines: 0, claim: 0, allowance: 0, total: 0 };
    person.lines += 1;
    person.claim += day(amounts.claimHalfDay, amounts.claimFullDay);
    person.allowance += day(amounts.daHalfDay, amounts.daFullDay);
    byStaff.set(first.staff.code, person);
  }
  const claims = [...byStaff.values()]
    .map((p) => ({ ...p, claim: round2(p.claim), allowance: round2(p.allowance), total: round2(p.claim + p.allowance) }))
    .sort((a, b) => a.staff.name.localeCompare(b.staff.name));
  return { claims, grandTotal: round2(claims.reduce((n, c) => n + c.total, 0)) };
}

/** Money as the Claims view shows it: Indian grouping, two decimals (1250 -> "1,250.00"). */
export const money = (n: number): string => n.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export interface AbstractRowData {
  date: string;
  session: SessionCode;
  counts: Record<string, number>;
  total: number;
}

/** People on each duty in each session; the duty columns are the duty labels in sorted order. */
export function expectedDutyAbstract(duties: readonly DutyData[]): { duties: string[]; rows: AbstractRowData[]; totals: Record<string, number>; total: number } {
  const labels = [...new Set(duties.map((d) => d.duty))].sort();
  const rows = new Map<string, AbstractRowData>();
  const totals: Record<string, number> = {};
  for (const d of duties) {
    const key = `${d.examDate}|${d.session}`;
    const row = rows.get(key) ?? { date: d.examDate, session: d.session, counts: {}, total: 0 };
    row.counts[d.duty] = (row.counts[d.duty] ?? 0) + 1;
    row.total += 1;
    totals[d.duty] = (totals[d.duty] ?? 0) + 1;
    rows.set(key, row);
  }
  return {
    duties: labels,
    rows: [...rows.values()].sort((a, b) => a.date.localeCompare(b.date) || a.session.localeCompare(b.session)),
    totals,
    total: duties.length,
  };
}

/* ---------- the temporary range test ---------- */

const addDays = (date: string, days: number) => new Date(new Date(`${date}T00:00:00Z`).getTime() + days * 86_400_000).toISOString().slice(0, 10);
const fullDayHolidays = new Set(HOLIDAYS.filter((h) => h.fullDay).map((h) => h.date));

/**
 * The same duty for every working day of a range: the app leaves out Sundays and full-day holidays (Saturdays are
 * working days for exam duties). The range is the first two days of the semester's exam.
 */
export function temporaryDutyRange(semester: number): { from: string; to: string; days: string[] } {
  const from = examStartDate(semester);
  const to = addDays(from, 1);
  const days = [from, to].filter((d) => new Date(`${d}T00:00:00Z`).getUTCDay() !== 0 && !fullDayHolidays.has(d));
  return { from, to, days };
}
