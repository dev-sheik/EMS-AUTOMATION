import type { Page } from '@playwright/test';

/** What a test sees of the app's own confirm dialog, shaped like Playwright's browser Dialog so call sites read the same. */
export interface ConfirmDialog {
  message(): string;
  accept(): Promise<void>;
  dismiss(): Promise<void>;
}

/**
 * The app asks "Are you sure?" in its own dialog (role alertdialog "Confirm"), not the browser's window.confirm, so
 * page.once('dialog') no longer sees it. Call this BEFORE the click that opens the prompt: it waits in the background
 * for the dialog, reads its text and hands it to `handler`, which decides with accept() (the confirming button) or
 * dismiss() (Cancel). If no prompt shows up within 10 s nothing happens; the test's own assertions then fail.
 */
export function onceConfirm(page: Page, handler: (dialog: ConfirmDialog) => void | Promise<void>): void {
  const dialog = page.getByRole('alertdialog', { name: 'Confirm' });
  void (async () => {
    try {
      await dialog.waitFor({ state: 'visible', timeout: 10_000 });
    } catch {
      return;
    }
    const text = (await dialog.locator('p').first().textContent()) ?? '';
    await handler({
      message: () => text,
      accept: () => dialog.getByRole('button').last().click(),
      dismiss: () => dialog.getByRole('button', { name: 'Cancel' }).click(),
    });
  })();
}
