# Krikbuzz Live UI review

The two preview PNGs in this directory show the production builds in Chromium with synthetic data. UI-mobile-preview.png shows the home screen, fan authentication and administrator login at 375 CSS pixels. UI-desktop-preview.png shows the home screen at 1280 pixels.

## Implemented

- Fan and administrator UI updates, first-use language choice, accessible skip navigation, focus on page change, mobile shortcuts and tap targets, loading skeleton and retry states. Ask now opens the question screen. Match cards show the cycle number.
- The 1080 × 1920, 60 fps, four-second launch clip uses client/public/logo.png. It plays while the JavaScript bundle loads. Fast starts can skip most of it. Reduced motion uses a static logo.
- An optional fan-only checkbox saves the existing two-hour bearer token in sessionStorage for this tab. No password or profile is stored there. The server checks current account and role via GET /api/auth/session on refresh. A rejected session is cleared. Admin login remains in memory. Same-origin scripts can read tab storage, so maintain XSS controls and do not opt in on shared devices. Sign-out clears the tab copy, without revoking other valid JWTs.
- First-ball countdown uses the server's remaining scheduled interval after a new match opens. It is approximate and disappears on the next ball. The simulator still opens the next cycle immediately, with its existing delivery cadence.
- Deploy the API and fan UI together for restoration and countdown support. No database migration is needed for this UI batch.

## Checks and limitations

Both production builds completed. Eight HTTP/auth tests passed with a test database stub. The UI checks used Chromium with synthetic HTTP and WebSocket responses, serving built assets through a Playwright harness. Responsive flows passed at 320, 375, 768, 1024 and 1440 CSS pixels. English/Hindi navigation, admin role rejection and dashboard controls, opt-in restore, logout, countdown, history, predictions, fan profiles and keyboard navigation were exercised. The local PWA test used a synthetic server. Chromium's offline switch alone left the loopback server reachable to the service worker. When that server was stopped as well, the saved scorecard and private-cache exclusion checks passed.

Physical phones, real push delivery, Firefox and Safari, assistive technology, full fluent Hindi review of dynamic text, hosted deployment and live-provider testing remain open. Names and user-authored content remain in their original language. These checks do not certify contest compliance.
