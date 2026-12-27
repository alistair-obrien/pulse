import { defineConfig } from '@playwright/test';

const baseURL = 'http://127.0.0.1:5186';

export default defineConfig({
    testDir: './tests',
    use: {
        baseURL,
        channel: process.env.PLAYWRIGHT_CHANNEL,
        viewport: { width: 390, height: 844 }
    },
    webServer: {
        command: 'node node_modules/vite/bin/vite.js --host 127.0.0.1 --port 5186 --strictPort --mode localhost',
        url: baseURL,
        env: {
            VITE_API_URL: baseURL,
            VITE_GOOGLE_LOGIN_WEBCLIENT_ID: 'test-client',
            VITE_VERSION_TEXT_ENABLED: 'false'
        }
    }
});
