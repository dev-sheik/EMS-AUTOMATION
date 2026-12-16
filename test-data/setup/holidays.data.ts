import { BATCH_YEAR } from '../../config';

export interface HolidayData {
  /** yyyy-mm-dd */
  date: string;
  nature: string;
  /** True for a whole day; otherwise the periods (1 to 8) the holiday covers. */
  fullDay: boolean;
  periods: readonly number[];
}

/** The year the batch-2022 students sit their final exams in; its holidays decide which days exams can be scheduled. */
export const HOLIDAY_YEAR = BATCH_YEAR + 4;

export const HOLIDAYS: readonly HolidayData[] = [
  { date: `${HOLIDAY_YEAR}-09-15`, nature: 'College Annual Day', fullDay: false, periods: [1, 2, 3, 4] },
  { date: `${HOLIDAY_YEAR}-10-02`, nature: 'Gandhi Jayanthi', fullDay: true, periods: [] },
  { date: `${HOLIDAY_YEAR}-10-19`, nature: 'Ayudha Pooja', fullDay: true, periods: [] },
  // Falls on a Sunday: "Add all Sundays" must leave it alone.
  { date: `${HOLIDAY_YEAR}-11-08`, nature: 'Deepavali', fullDay: true, periods: [] },
  { date: `${HOLIDAY_YEAR}-12-24`, nature: 'Christmas Eve', fullDay: false, periods: [5, 6, 7, 8] },
];

export const SUNDAY_NATURE = 'Sunday Holiday';

/** A throw-away holiday for the add, edit and delete test (a Wednesday, so it never meets a Sunday). */
export const TEMPORARY_HOLIDAY: HolidayData = { date: `${HOLIDAY_YEAR}-06-17`, nature: 'Temporary Holiday', fullDay: true, periods: [] };

const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII'];
const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** "Full", or the periods as roman numerals, for example "I, II". */
export const hoursText = (h: Pick<HolidayData, 'fullDay' | 'periods'>): string => (h.fullDay ? 'Full' : [...h.periods].sort((a, b) => a - b).map((p) => ROMAN[p]).join(', '));

export const romanOf = (period: number): string => ROMAN[period]!;

/** Weekday name of an ISO date, worked out in UTC so the machine's time zone cannot change it. */
export const weekdayOf = (iso: string): string => WEEKDAYS[new Date(`${iso}T00:00:00Z`).getUTCDay()]!;

/** dd-mm-yyyy, the way the list shows a date. */
export const displayDate = (iso: string): string => iso.split('-').reverse().join('-');

/** Every Sunday of a year, as ISO dates. */
export function sundaysOf(year: number): string[] {
  const out: string[] = [];
  for (let d = new Date(Date.UTC(year, 0, 1)); d.getUTCFullYear() === year; d = new Date(d.getTime() + 86_400_000)) {
    if (d.getUTCDay() === 0) out.push(d.toISOString().slice(0, 10));
  }
  return out;
}
