export type NonLetterResult = 'PASS' | 'RE-APPEAR' | 'FAIL';

export interface NonLetterGradeData {
  code: string;
  description: string;
  /** Shown in the Result column. A class that is neither a pass nor a re-appear is a FAIL. */
  result: NonLetterResult;
}

/** ECA classifications used by the 2022 batch. Codes sort as numbers. */
export const NON_LETTER_GRADES: readonly NonLetterGradeData[] = [
  { code: '1', description: 'FIRST CLASS WITH DISTINCTION', result: 'PASS' },
  { code: '2', description: 'FIRST CLASS', result: 'PASS' },
  { code: '3', description: 'SECOND CLASS', result: 'PASS' },
  { code: '4', description: 'RE-APPEAR', result: 'RE-APPEAR' },
  { code: '5', description: 'FAILED', result: 'FAIL' },
];

/** A throw-away class for the add, edit and delete test. */
export const TEMPORARY_NON_LETTER_GRADE: NonLetterGradeData = { code: 'TMPE2E', description: 'TEMPORARY CLASS', result: 'PASS' };
