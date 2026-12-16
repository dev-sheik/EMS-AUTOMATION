export interface SeatPos {
  row: number;
  column: number;
}

export interface HallData {
  name: string;
  rows: number;
  columns: number;
  numberingOrder: 'Vertical' | 'Horizontal';
  direction: 'Straight' | 'Curved';
  /** Seats that are actually numbered (the hall may have more grid cells than occupants). */
  occupants: number;
  /** Damaged seats by their permanent position on the grid, not by number. */
  damaged: readonly SeatPos[];
}

/**
 * Seat numbers on the grid, worked out from the rules on the screen: vertical numbering runs down each column and
 * horizontal runs along each row; "curved" reverses every other column (or row), so the numbering carries on where the
 * previous line ended. null is a grid cell with no seat.
 */
export function expectedSeatGrid(h: Pick<HallData, 'rows' | 'columns' | 'numberingOrder' | 'direction' | 'occupants'>): (number | null)[][] {
  const grid: (number | null)[][] = Array.from({ length: h.rows }, () => Array<number | null>(h.columns).fill(null));
  const vertical = h.numberingOrder === 'Vertical';
  const lines = vertical ? h.columns : h.rows;
  const length = vertical ? h.rows : h.columns;
  let next = 1;
  for (let line = 0; line < lines && next <= h.occupants; line += 1) {
    const reversed = h.direction === 'Curved' && line % 2 === 1;
    for (let step = 0; step < length && next <= h.occupants; step += 1) {
      const position = reversed ? length - 1 - step : step;
      const [row, column] = vertical ? [position, line] : [line, position];
      grid[row]![column] = next;
      next += 1;
    }
  }
  return grid;
}

/** The number of the seat at a grid position, or null when there is no seat there. */
export const seatNumberAt = (h: HallData, pos: SeatPos): number | null => expectedSeatGrid(h)[pos.row - 1]?.[pos.column - 1] ?? null;

/** Seats that can be given to students: occupants minus the damaged seats that carry a number. */
export const availableSeats = (h: HallData): number => h.occupants - h.damaged.filter((d) => seatNumberAt(h, d) !== null).length;

export const EXAM_HALLS: readonly HallData[] = [
  { name: 'Hall A101', rows: 5, columns: 6, numberingOrder: 'Vertical', direction: 'Straight', occupants: 30, damaged: [] },
  // 6 x 5 = 30 grid cells but only 28 seats, so the last two cells are empty.
  { name: 'Hall A102', rows: 6, columns: 5, numberingOrder: 'Horizontal', direction: 'Curved', occupants: 28, damaged: [{ row: 1, column: 2 }, { row: 3, column: 3 }] },
  { name: 'Hall B201', rows: 8, columns: 5, numberingOrder: 'Vertical', direction: 'Curved', occupants: 36, damaged: [{ row: 2, column: 1 }] },
];

/** A throw-away hall for the add, edit and delete test. */
export const TEMPORARY_HALL: HallData = {
  name: 'Hall TMP E2E', rows: 3, columns: 4, numberingOrder: 'Vertical', direction: 'Straight', occupants: 12, damaged: [],
};
