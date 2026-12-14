import { Page } from '@playwright/test';
import { BasePage } from '../BasePage';

/** Exam Timetable (EP-07) */
export class ExamTimetablePage extends BasePage {
  readonly path = '/exam-preparation/exam-timetable';

  constructor(page: Page) {
    super(page);
  }
}
