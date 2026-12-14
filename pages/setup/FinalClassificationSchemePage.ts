import { Page } from '@playwright/test';
import { BatchSchemePage, SchemeColumn } from './BatchSchemePage';

/** Final Classification Scheme (SU-06): CGPA ranges, grades and classifications for a batch onwards. */
export class FinalClassificationSchemePage extends BatchSchemePage {
  readonly path = '/setup/final-classification';
  protected readonly rangeNoun = 'CGPA range';
  protected readonly columns: readonly SchemeColumn[] = [
    { label: 'CGPA from', kind: 'decimal' },
    { label: 'CGPA to', kind: 'decimal' },
    { label: 'Grade', kind: 'text' },
    { label: 'Classification: first attempt', kind: 'text' },
    { label: 'Classification: cleared with arrear', kind: 'text' },
    { label: 'Classification: for rejoin categories', kind: 'text' },
  ];

  constructor(page: Page) {
    super(page);
  }
}
