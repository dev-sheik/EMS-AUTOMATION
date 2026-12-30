import { Page, expect } from '@playwright/test';

/** One sheet of paper as the app laid it out: its heading, its lines of text, its table rows and the boxes of a seating chart. */
export interface PrintedSheet {
  heading: string;
  lines: string[];
  /** The cell texts of every table row with data cells. */
  rows: string[][];
  /** The texts inside each box of a chart (the seat number and who sits there). */
  boxes: string[][];
  /** Everything written on the sheet, as one line. */
  text: string;
  /** The texts drawn in its pictures: the digits under a barcode, the words of a book reference slip. */
  drawn: string[];
}

/**
 * Like capturePrint, for a printout of several sheets or with tables: returns each sheet's heading, lines, table rows and
 * chart boxes, read at the moment the app calls the printer.
 */
export async function capturePrintedSheets(page: Page, action: () => Promise<void>): Promise<PrintedSheet[]> {
  await page.evaluate(() => {
    const w = window as unknown as { emsSheets: unknown[] };
    w.emsSheets = [];
    const text = (e: Element) => (e.textContent ?? '').replace(/\s+/g, ' ').trim();
    window.print = () => {
      const articles = [...document.querySelectorAll('.page-application article, .page-bundle-reference article, article.page-nominal-roll')];
      w.emsSheets = articles.map((sheet) => ({
        heading: text(sheet.querySelector('h1') ?? sheet),
        lines: [...sheet.querySelectorAll('p')].map(text),
        rows: [...sheet.querySelectorAll('tr')].map((tr) => [...tr.querySelectorAll('td')].map(text)).filter((cells) => cells.length > 0),
        boxes: [...sheet.querySelectorAll('div.grid > div.border')].map((box) => [...box.children].map(text)),
        text: text(sheet),
        drawn: [...sheet.querySelectorAll('svg text')].map(text),
      }));
      window.dispatchEvent(new Event('afterprint'));
    };
  });
  await action();
  const sheets = () => page.evaluate(() => (window as unknown as { emsSheets: PrintedSheet[] }).emsSheets);
  await expect.poll(async () => (await sheets()).length, { message: 'something must be sent to the printer' }).toBeGreaterThan(0);
  return sheets();
}

/**
 * Letters and orders are printed through the browser's print dialog, which blocks a headed run. This swaps
 * `window.print` on the open page for a stand-in that keeps the text of what was laid out for printing (the app puts
 * it in a `.page-application` block that only shows on paper) and tells the app printing is over, then runs `action`
 * (the click on a Print button) and returns that text. The stand-in lasts until the next page load.
 */
export async function capturePrint(page: Page, action: () => Promise<void>): Promise<string> {
  await page.evaluate(() => {
    const w = window as unknown as { emsPrinted: string[] };
    w.emsPrinted = [];
    window.print = () => {
      w.emsPrinted.push(document.querySelector('.page-application')?.textContent ?? '');
      window.dispatchEvent(new Event('afterprint'));
    };
  });
  await action();
  const printed = () => page.evaluate(() => (window as unknown as { emsPrinted: string[] }).emsPrinted.join('\n'));
  await expect.poll(printed, { message: 'something must be sent to the printer' }).not.toBe('');
  return printed();
}

/**
 * For a list the app prints from a page of its own making (a hidden frame, e.g. Holidays): returns the text of that
 * page's headings and its table rows instead of opening the print dialog.
 */
export async function capturePrintedFrame(page: Page, action: () => Promise<void>): Promise<{ headings: string[]; rows: string[][] }> {
  type Printed = { headings: string[]; rows: string[][] } | null;
  await page.evaluate(() => {
    const w = window as unknown as { emsFrame: unknown };
    w.emsFrame = null;
    const { body } = document;
    const append = body.appendChild.bind(body);
    body.appendChild = <T extends Node>(node: T): T => {
      append(node);
      const frame = node instanceof HTMLIFrameElement ? node.contentWindow : null;
      if (frame) {
        frame.print = () => {
          const text = (e: Element) => (e.textContent ?? '').trim();
          w.emsFrame = {
            headings: [...frame.document.querySelectorAll('h1, h2')].map(text),
            rows: [...frame.document.querySelectorAll('tbody tr')].map((tr) => [...tr.children].map(text)),
          };
        };
      }
      return node;
    };
  });
  try {
    await action();
    const printed = () => page.evaluate(() => (window as unknown as { emsFrame: Printed }).emsFrame);
    await expect.poll(printed, { message: 'something must be sent to the printer' }).not.toBeNull();
    return (await printed()) as NonNullable<Printed>;
  } finally {
    // Takes the stand-in off again: the page's own appendChild is the one every element has.
    await page.evaluate(() => void Reflect.deleteProperty(document.body, 'appendChild'));
  }
}

/** What a screen that prints itself puts on paper. */
export interface PrintedPage {
  /** Everything readable, as one line. What stands in a box or drop-down is not in it: see `tables`. */
  text: string;
  /** Each table, heading row first: the text of every cell on paper, a box or drop-down by what it holds. */
  tables: string[][][];
  /** Panels whose content does not fit: on paper nobody can scroll, so the rest of it would be missing. */
  cutOff: string[];
}

/** The part of an A4 page (landscape) inside the app's 12 mm margins, in pixels. */
const PAPER_WIDTH = 1032;

/** For a screen that prints itself (its filters and buttons hidden on paper): what would be on the paper. */
export async function capturePrintedPage(page: Page, action: () => Promise<void>): Promise<PrintedPage> {
  await page.evaluate(() => {
    const w = window as unknown as { emsPrints: number };
    w.emsPrints = 0;
    window.print = () => void (w.emsPrints += 1);
  });
  await action();
  await expect.poll(() => page.evaluate(() => (window as unknown as { emsPrints: number }).emsPrints), { message: 'the page must be sent to the printer' }).toBe(1);
  const screenSize = page.viewportSize();
  await page.emulateMedia({ media: 'print' });
  if (screenSize) await page.setViewportSize({ width: PAPER_WIDTH, height: screenSize.height });
  try {
    return await page.evaluate(() => {
      const onPaper = (e: Element) => e.getClientRects().length > 0;
      const read = (node: Node): string => {
        if (node instanceof HTMLInputElement) return node.type === 'checkbox' || node.type === 'radio' ? '' : node.value;
        if (node instanceof HTMLSelectElement) return node.selectedOptions[0]?.text ?? '';
        if (node instanceof Element && !onPaper(node)) return '';
        return node.nodeType === Node.TEXT_NODE ? (node.textContent ?? '') : [...node.childNodes].map(read).join(' ');
      };
      const tidy = (s: string) => s.replace(/\s+/g, ' ').trim();
      return {
        text: tidy(document.body.innerText),
        tables: [...document.querySelectorAll('table')].filter(onPaper).map((t) => [...t.rows].filter(onPaper).map((r) => [...r.cells].filter(onPaper).map((c) => tidy(read(c))))),
        cutOff: [...document.querySelectorAll('main, main section, main div')]
          .filter(onPaper)
          .filter((e) => {
            const { overflowX, overflowY } = getComputedStyle(e);
            return (overflowX !== 'visible' && e.scrollWidth > e.clientWidth + 1) || (overflowY !== 'visible' && e.scrollHeight > e.clientHeight + 1);
          })
          .map((e) => `${tidy(e.textContent ?? '').slice(0, 60)}: ${e.scrollWidth} x ${e.scrollHeight} in ${e.clientWidth} x ${e.clientHeight}`),
      };
    });
  } finally {
    await page.emulateMedia({ media: null });
    if (screenSize) await page.setViewportSize(screenSize);
  }
}
