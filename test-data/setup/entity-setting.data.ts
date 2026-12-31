import { BATCH2022 } from './programmes-branches.data';
import { BOARDS, DEPARTMENTS, STAFF } from './staff.data';
import { SUBJECTS } from './subjects.data';

/**
 * Entity Setting (SU-17): the four short lists every other screen chooses from. The entries the college really uses come
 * from the other modules' data (a batch from Programmes, a department from Staff); what is here is how the screen words
 * them, and the temporary entries its own tests add and delete again.
 */
export type YearList = 'batches' | 'regulations';
export type NameList = 'boards' | 'departments';
export type EntityList = YearList | NameList;

export interface EntityListData {
  key: EntityList;
  /** The list on the left and the heading on the right. */
  title: string;
  /** One entry, as the delete question names it. */
  singular: string;
}

export const ENTITY_LISTS: readonly EntityListData[] = [
  { key: 'batches', title: 'Batches', singular: 'batch' },
  { key: 'regulations', title: 'Regulations', singular: 'regulation' },
  { key: 'boards', title: 'Boards', singular: 'board' },
  { key: 'departments', title: 'Departments', singular: 'department' },
];

export const entityList = (key: EntityList): EntityListData => ENTITY_LISTS.find((l) => l.key === key)!;

const count = (n: number, one: string, many: string): string => `${n} ${n === 1 ? one : many}`;

const alreadyListed = (list: EntityList, value: string): string =>
  list === 'batches' || list === 'regulations' ? `${value} is already in the list of ${list}.` : `That ${entityList(list).singular} is already in the list.`;

const inUse = (list: EntityList, value: string, usedBy: string) => ({ list, value, usedBy, refusal: alreadyListed(list, value) });

/** The entries the data set uses, with a part of what "Used by" says about each, and the refusal when one is added again. */
export const ENTRIES_IN_USE: readonly { list: EntityList; value: string; usedBy: string; refusal: string }[] = [
  inUse('batches', String(BATCH2022.year), count(SUBJECTS.length, 'subject', 'subjects')),
  inUse('regulations', String(BATCH2022.year), 'programme details'),
  ...BOARDS.map((board) => inUse('boards', board, count(STAFF.filter((s) => s.board === board).length, 'staff member', 'staff'))),
  ...DEPARTMENTS.map((department) => inUse('departments', department, count(STAFF.filter((s) => s.department === department).length, 'staff member', 'staff'))),
];

/** A batch typed wrongly (2062 for 2026), far from any real one: it can be deleted while nothing uses it. */
export const TEMPORARY_BATCH = 2062;
/** A regulation older than batch 2022, so that batch may follow it, and one that starts after it, which it may not. */
export const TEMPORARY_REGULATION = 2021;
export const LATER_REGULATION = 2062;

export interface TemporaryNameData {
  list: NameList;
  name: string;
  renamed: string;
}

export const TEMPORARY_NAMES: readonly TemporaryNameData[] = [
  { list: 'departments', name: 'E2E Artificial Intelligence', renamed: 'E2E Artificial Intelligence and Data Science' },
  { list: 'boards', name: 'E2E Board of Studies', renamed: 'E2E Board of Studies, Autonomous' },
];

/** A department added with the "+" beside the drop-down of the Staff form. */
export const DEPARTMENT_ADDED_ON_STAFF = 'E2E Department added on Staff';

export const LONGEST_NAME = 120;

/** What the screen says when it refuses a year. */
export const ENTITY_REFUSALS = { year: 'Enter a year such as 2025' } as const;
