import { Page, expect } from '@playwright/test';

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
