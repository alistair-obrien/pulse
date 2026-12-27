import { expect, test, type Page } from '@playwright/test';

const session = { accessToken: 'test', userId: 'test', refreshToken: 'test', expiryInSeconds: 3600 };

async function openMe(page: Page) {
    await page.goto('/');
    await page.getByRole('button', { name: 'Me', exact: true }).click();
}

test.beforeEach(async ({ page }) => {
    // Stub Google and Pulse. No external account, API, or remote assets are needed.
    await page.route('https://**', route => route.abort());
    await page.route('https://accounts.google.com/gsi/client', route => route.fulfill({
        contentType: 'text/javascript',
        body: `window.google = { accounts: { oauth2: {
            initCodeClient: options => ({
                requestCode() { options.callback({ code: 'test-code' }); }
            })
        }}};`
    }));
    await page.route('/api/**', route => route.fulfill({ json: {} }));
    await page.route('**/api/userdata', route => route.fulfill({ json: { displayName: 'Taylor' } }));
    await openMe(page);
});

test('edits the local profile and remembers version visibility', async ({ page }) => {
    await page.getByRole('button', { name: 'Edit display name' }).click();
    await page.getByRole('textbox', { name: 'Display name' }).fill('Robin');
    await page.getByRole('button', { name: 'Save' }).click();
    await page.getByRole('switch').click();
    await page.reload();
    await page.getByRole('button', { name: 'Me', exact: true }).click();
    await expect(page.locator('.me-profile')).toContainText('Robin');
    await expect(page.getByRole('switch')).toBeChecked();
    await expect(page.locator('#version-tag')).toBeVisible();
});

test('shows a connection error and retries sign-in, then returns to the local profile on sign-out', async ({ page }) => {
    let attempts = 0;
    await page.route('**/api/auth/google', route => ++attempts === 1
        ? route.abort('failed') : route.fulfill({ json: session }));
    await page.getByText('Sign in with Google').click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toHaveAccessibleName('Couldn’t sign in');
    await dialog.getByText('Try again').click();
    await expect(dialog).toHaveAccessibleName('You’re signed in');
    await dialog.getByText('Done').click();
    await expect(page.locator('.me-profile')).toContainText('Taylor');
    await page.getByText('Sign out', { exact: true }).click();
    await dialog.getByText('Sign out', { exact: true }).click();
    await expect(page.locator('.me-profile')).toContainText('Local profile');
    await expect(page.locator('.me-profile')).not.toContainText('Taylor');
    expect(attempts).toBe(2);
});

test('cancelling sign-in ignores a late Google callback', async ({ page }) => {
    await page.route('https://accounts.google.com/gsi/client', route => route.fulfill({
        contentType: 'text/javascript',
        body: `window.google = { accounts: { oauth2: {
            initCodeClient: options => ({
                requestCode() {
                    window.addEventListener('late-code', () => options.callback({ code: 'late' }));
                    document.body.dataset.popup = 'waiting';
                }
            })
        }}};`
    }));
    const requests: string[] = [];
    page.on('request', request => requests.push(request.url()));
    await page.getByText('Sign in with Google').click();
    await expect(page.getByRole('dialog')).toHaveAccessibleName('Signing in…');
    await expect(page.locator('body')).toHaveAttribute('data-popup', 'waiting');
    await page.getByText('Cancel').click();
    await page.evaluate(() => window.dispatchEvent(new Event('late-code')));
    await expect(page.getByRole('dialog')).not.toBeVisible();
    await expect(page.locator('.me-profile')).toContainText('Local profile');
    expect(requests.filter(url => url.endsWith('/api/auth/google'))).toHaveLength(0);
});

test('explains a blocked Google popup and allows staying offline', async ({ page }) => {
    await page.route('https://accounts.google.com/gsi/client', route => route.fulfill({
        contentType: 'text/javascript',
        body: `window.google = { accounts: { oauth2: {
            initCodeClient: options => ({
                requestCode() { options.error_callback({ type: 'popup_failed_to_open' }); }
            })
        }}};`
    }));
    await page.getByText('Sign in with Google').click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toContainText('Allow pop-ups');
    await dialog.getByText('Stay offline').click();
    await expect(dialog).not.toBeVisible();
    await expect(page.getByText('Sign in with Google')).toBeFocused();
});

test('retries only cloud sync after sign-in has succeeded', async ({ page }) => {
    let logins = 0;
    await page.route('**/api/auth/google', route => {
        logins++;
        return route.fulfill({ json: session });
    });
    await page.route('**/api/metrics/*', route => route.fulfill({ status: 503 }), { times: 1 });
    await page.getByText('Sign in with Google').click();
    const dialog = page.getByRole('dialog');
    await expect(dialog).toHaveAccessibleName('Couldn’t sync');
    await dialog.getByText('Try again').click();
    await expect(dialog).toHaveAccessibleName('Sync complete');
    expect(logins).toBe(1);
});
