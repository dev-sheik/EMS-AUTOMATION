import { subjectByCode } from '../setup/subjects.data';

/**
 * Question Paper Template (EP-16): the parts, questions and marks of each written paper of an exam cycle. Every paper
 * valued out of 100 uses the standard template until another is saved for it, and once marks are entered its template
 * is locked. The batch's own papers all have marks, so the edits are tried on a TEMPORARY paper: a copy of a semester-1
 * subject with a Q.P. code of its own, which nobody writes. It is removed again after the tests.
 */

/** One part of a paper: so many questions of the same mark, all compulsory or each a choice of A or B. */
export interface TemplatePart {
  count: number;
  answered: 'Answer all' | 'Either A or B';
  mark: number;
}

/** Part A 10 × 2, Part B 5 × 16 (A or B): 100. */
export const STANDARD_PARTS: readonly TemplatePart[] = [
  { count: 10, answered: 'Answer all', mark: 2 },
  { count: 5, answered: 'Either A or B', mark: 16 },
];

/** A setter's paper with a Part C: 10 × 2 + 5 × 13 (A or B) + 1 × 15 = 100. */
export const PART_C_PAPER: readonly TemplatePart[] = [
  { count: 10, answered: 'Answer all', mark: 2 },
  { count: 5, answered: 'Either A or B', mark: 13 },
  { count: 1, answered: 'Answer all', mark: 15 },
];

/** Engineering graphics: 5 × 20 (A or B). */
export const GRAPHICS_PARTS: readonly TemplatePart[] = [{ count: 5, answered: 'Either A or B', mark: 20 }];

/** The most a script can score: a choice of A or B counts once. */
export const partsTotal = (parts: readonly TemplatePart[]): number => parts.reduce((sum, p) => sum + p.count * p.mark, 0);

/** The columns the mark entry screen gets: "1" … for compulsory questions, "11-A (i)" and "11-B (i)" for a choice. */
export function templateColumns(parts: readonly TemplatePart[]): { label: string; max: number }[] {
  let question = 0;
  return parts.flatMap((p) =>
    Array.from({ length: p.count }, () => {
      question += 1;
      const labels = p.answered === 'Answer all' ? [String(question)] : [`${question}-A (i)`, `${question}-B (i)`];
      return labels.map((label) => ({ label, max: p.mark }));
    }).flat(),
  );
}

/** The subject copied for the temporary paper, the copy's code (Clone adds -COPY) and its Q.P. code. */
export const TEMPLATE_SOURCE = subjectByCode('CS1001');
export const TEMPLATE_SUBJECT = { ...TEMPLATE_SOURCE, code: `${TEMPLATE_SOURCE.code}-COPY`, name: `${TEMPLATE_SOURCE.name} (copy)` };
export const TEMPLATE_QP_CODE = 'QPTEMPLATE1';

/** The app's wording on this screen. */
export const TEMPLATE_TEXT = {
  inUse: 'Marks are entered against this template; it cannot change.',
  wrongTotal: (total: number, valuedOutOf: number) =>
    `The questions add up to ${total} (either / or questions counted once), but the paper is valued out of ${valuedOutOf}.`,
  noCount: (part: string) => `Part ${part}: enter how many questions (1 to 100).`,
  noMark: (part: string) => `Part ${part}: enter the mark of each question (above 0).`,
  backToStandard: (qpCode: string) => `Go back to the standard layout for ${qpCode}? The template saved for it is removed.`,
  discard: 'Discard your unsaved changes?',
} as const;
