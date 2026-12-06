import { expect, test as setup } from '@playwright/test';

import { gotoWithRetry, SAMPLE_STATE } from './fixtures';

// Enter the sample list the way a visitor does: the example button on the home page.
setup('enter the sample list', async ({ page }) => {
  await gotoWithRetry(page, '/');
  await page.locator('form[action="/demo"] button[type="submit"]').click();
  await expect(page.getByRole('heading', { level: 1, name: 'Your tracked prices' })).toBeVisible({ timeout: 30_000 });
  await page.context().storageState({ path: SAMPLE_STATE });
});
