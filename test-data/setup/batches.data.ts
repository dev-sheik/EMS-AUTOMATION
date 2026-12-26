import { BATCH_YEAR, BATCH_YEARS } from '../../config';

/**
 * Several batches at once, as in a real college: while batch 2022 is in its second year, batch 2023 sits in the first,
 * and so on. Every batch is taken into the same exam cycles, each in its own semester:
 *
 *   exam  cycle          2022  2023  2024  2025
 *   1     NOV/DEC 2022   S1
 *   2     APR/MAY 2023   S2
 *   3     NOV/DEC 2023   S3    S1
 *   4     APR/MAY 2024   S4    S2
 *   5     NOV/DEC 2024   S5    S3    S1
 *   6     APR/MAY 2025   S6    S4    S2
 *   7     NOV/DEC 2025   S7    S5    S3    S1
 *   8     APR/MAY 2026   S8    S6    S4    S2     (batch 2022 graduates)
 *
 * The data is keyed by the EXAM NUMBER (the first column). For batch 2022 it is also the semester, which is why the
 * module specs, all written for batch 2022, can go on saying "semester n".
 */

/** The semesters of the programme (UG: 8). */
export const PROGRAMME_SEMESTERS = 8;

/** An exam: the n-th end-semester exam since batch 2022 joined (1-8), or the supplementary exam after the eighth. */
export type ExamNo = number | 'SUPPLEMENTARY';

/** How many exams were held before the batch's first one: 0 for 2022, 2 for 2023, 4 for 2024 ... */
const examsBefore = (batch: number): number => 2 * (batch - BATCH_YEAR);

/** The semester a batch writes in an exam (below 1 before it joined, above 8 after it left). */
export const batchSemester = (batch: number, exam: number): number => exam - examsBefore(batch);

/** The exam a batch writes a semester's subjects in for the first time. */
export const examOfSemester = (batch: number, semester: number): number => semester + examsBefore(batch);

/** Whether the batch is studying when the exam is held. */
export const isBatchInExam = (batch: number, exam: number): boolean => {
  const semester = batchSemester(batch, exam);
  return semester >= 1 && semester <= PROGRAMME_SEMESTERS;
};

/** The batches that write an exam, oldest first. The supplementary exam is held for the graduating batch only. */
export const batchesInExam = (exam: ExamNo): number[] => (exam === 'SUPPLEMENTARY' ? [BATCH_YEAR] : BATCH_YEARS.filter((b) => isBatchInExam(b, exam)));

/** The batch that writes its very first exam in this one (it was admitted that year), if any. */
export const batchAdmittedFor = (exam: number): number | undefined => BATCH_YEARS.find((b) => batchSemester(b, exam) === 1);

/** Whether a batch is part of the data set (EMS_BATCHES). */
export const hasBatch = (batch: number): boolean => BATCH_YEARS.includes(batch);

/** What a report calls something of a batch: batch 2022 as it is ("CIA1 CS1001"), any other with its year in front. */
export const batchKey = (batch: number, name: string): string => (batch === BATCH_YEAR ? name : `${batch} ${name}`);

/** "batch 2022 semester 3, batch 2023 semester 1": who writes an exam, for test titles and reports. */
export const examWriters = (exam: number): string =>
  batchesInExam(exam)
    .map((b) => `batch ${b} semester ${batchSemester(b, exam)}`)
    .join(', ');
