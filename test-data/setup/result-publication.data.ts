import { ExamCycleData, SUPPLEMENTARY_CYCLE, cycleOfSemester } from './exam-settings.data';

/**
 * Result Publication (SU-14): for every exam cycle, whether its results are published and from which date. A cycle
 * whose results are published is locked: its marks cannot be changed any more (Individual Mark Entry says so). So a
 * semester's results are published last, after mark entry and moderation, and never before its marks are all in.
 */

/** How a cycle's row names its semester and term on the screen ("Odd semester", "End semester"). */
export const publicationRowLabel = (cycle: Pick<ExamCycleData, 'semester' | 'term'>): string => `${cycle.semester} semester, ${cycle.term}`;

/**
 * The day a semester's results are published: about two months after its exams, 20 January after a NOV/DEC exam and
 * 20 June after an APR/MAY one. Every one of batch 2022's dates has passed, so each published cycle is "Live".
 */
export function publicationDate(semesterNo: number): string {
  const cycle = cycleOfSemester(semesterNo);
  return cycle.semester === 'Odd' ? `${cycle.year + 1}-01-20` : `${cycle.year + 1}-06-20`;
}

/** The day the supplementary exam's results are published: 20 August, about six weeks after its July exam. */
export const SUPPLEMENTARY_PUBLICATION_DATE = `${SUPPLEMENTARY_CYCLE.year + 1}-08-20`;

/** A date still to come, to see a published row wait as "Scheduled" (restored afterwards). */
export const FUTURE_PUBLICATION_DATE = '2099-01-20';

/** What the Status column says. */
export const PUBLICATION_STATUS = { live: 'Live', scheduled: 'Scheduled', notPublished: 'Not published' } as const;
