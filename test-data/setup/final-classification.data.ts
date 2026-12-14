import { BATCH_YEAR } from '../../config';
import type { SchemeData } from '../../pages/setup/BatchSchemePage';

/** Final classification for the 2022 batch onwards. Keys are the column headings on the screen. */
export const FINAL_CLASSIFICATION_SCHEME: SchemeData = {
  effectiveFrom: BATCH_YEAR,
  bands: [
    { 'CGPA from': 8.5, 'CGPA to': 10, Grade: 'O', 'Classification: first attempt': 'First Class with Distinction', 'Classification: cleared with arrear': 'First Class', 'Classification: for rejoin categories': 'First Class' },
    { 'CGPA from': 7, 'CGPA to': 8.49, Grade: 'A', 'Classification: first attempt': 'First Class', 'Classification: cleared with arrear': 'Second Class', 'Classification: for rejoin categories': 'Second Class' },
    { 'CGPA from': 6, 'CGPA to': 6.99, Grade: 'B', 'Classification: first attempt': 'Second Class', 'Classification: cleared with arrear': 'Second Class', 'Classification: for rejoin categories': 'Second Class' },
    { 'CGPA from': 5, 'CGPA to': 5.99, Grade: 'C', 'Classification: first attempt': 'Pass', 'Classification: cleared with arrear': 'Pass', 'Classification: for rejoin categories': 'Pass' },
    // A classification may be left empty.
    { 'CGPA from': 0, 'CGPA to': 4.99, Grade: 'U', 'Classification: first attempt': '', 'Classification: cleared with arrear': '', 'Classification: for rejoin categories': '' },
  ],
};
