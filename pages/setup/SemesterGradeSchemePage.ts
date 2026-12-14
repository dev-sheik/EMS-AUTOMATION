import { Page } from '@playwright/test';
import { BatchSchemePage, SchemeColumn } from './BatchSchemePage';

/** Semester Grade Scheme (SU-05): marks ranges, grades and grade points for a batch onwards. */
export class SemesterGradeSchemePage extends BatchSchemePage {
  readonly path = '/setup/semester-grades';
  protected readonly rangeNoun = 'grade range';
  protected readonly columns: readonly SchemeColumn[] = [
    { label: 'Marks from', kind: 'decimal' },
    { label: 'Marks to', kind: 'decimal' },
    { label: 'Classification', kind: 'text' },
    { label: 'Grade', kind: 'text' },
    { label: 'Grade point', kind: 'decimal' },
  ];

  constructor(page: Page) {
    super(page);
  }
}
