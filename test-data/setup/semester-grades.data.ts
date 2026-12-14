import { BATCH_YEAR } from '../../config';
import type { SchemeData } from '../../pages/setup/BatchSchemePage';

/** Grades for the 2022 batch onwards. Keys are the column headings on the screen. */
export const SEMESTER_GRADE_SCHEME: SchemeData = {
  effectiveFrom: BATCH_YEAR,
  bands: [
    { 'Marks from': 91, 'Marks to': 100, Classification: 'Outstanding', Grade: 'O', 'Grade point': 10 },
    { 'Marks from': 81, 'Marks to': 90, Classification: 'Excellent', Grade: 'A+', 'Grade point': 9 },
    { 'Marks from': 71, 'Marks to': 80, Classification: 'Very Good', Grade: 'A', 'Grade point': 8 },
    { 'Marks from': 61, 'Marks to': 70, Classification: 'Good', Grade: 'B+', 'Grade point': 7 },
    { 'Marks from': 56, 'Marks to': 60, Classification: 'Above Average', Grade: 'B', 'Grade point': 6 },
    { 'Marks from': 50, 'Marks to': 55, Classification: 'Average', Grade: 'C', 'Grade point': 5 },
    { 'Marks from': 0, 'Marks to': 49, Classification: 'Re-appear', Grade: 'U', 'Grade point': 0 },
  ],
};

/** A batch year that is only ever used for a moment by the add, edit and delete test. */
export const TEMPORARY_SCHEME_YEAR = 2099;
