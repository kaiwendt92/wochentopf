const { defineConfig, devices } = require('@playwright/test');
module.exports = defineConfig({
  testDir: 'tests/e2e',
  timeout: 30000,
  workers: 1, // Tests schalten den gemeinsamen Dienst kurz stumm, parallel würden sie sich stören
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: {
    baseURL: 'http://127.0.0.1:8123', locale: 'de-DE', timezoneId: 'Europe/Berlin', trace: 'retain-on-failure',
    launchOptions: process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {}
  },
  projects: [
    { name: 'handy', use: { ...devices['Pixel 7'], viewport: { width: 390, height: 844 } } },
    { name: 'rechner', use: { viewport: { width: 1100, height: 900 } } }
  ],
  webServer: [
    { command: 'python3 -m http.server 8123', url: 'http://127.0.0.1:8123', reuseExistingServer: true, stderr: 'ignore' },
    // Nachgebauter Supabase-Dienst mit echtem Postgres, siehe tests/dienst. SIGTERM, damit er seine Datenbank aufräumt.
    { command: 'exec node tests/dienst/start.mjs', url: 'http://127.0.0.1:8124/bereit', reuseExistingServer: false, gracefulShutdown: { signal: 'SIGTERM', timeout: 10000 } }
  ]
});
