# Downloaded build: acceptance checklist

This is a test plan, not a report of completed tests. Record PASS only after the named test is actually performed. Use an isolated staging environment, fictional data, disposable users and explicit permission. Do not post credentials, tokens, notification endpoints or real-user information in screenshots, logs or chat. Do not modify a production match.

## Before testing
- Set up the app following `LOCAL_SETUP.md` or `docs/AZURE_CONTEST_RUNBOOK.md`. Do not copy production databases or secrets into the project directory or archive.
- Apply migrations only to a backed-up, authorized database. Use a disposable fan, admin, and test fixture. Confirm XP is virtual, challenges use UTC, and pair names only appear where recorded.
- Use actual devices, browsers and assistive-technology versions relevant to the audience; record the platform, versions, date, and observations. An emulator, browser accessibility tree or automation does not prove physical-device or screen-reader behavior.

## Hindi quality and cross-browser review
For English and Hindi, test first-use choice, persistence, language switching, login, account, live and past scorecards, analytics, profiles, admin, errors and alerts. In Chromium, Firefox and Safari/WebKit check required and invalid email inputs, correction, and English restoration. Check short/long screens, zoom and text wrapping. A fluent Hindi reviewer should review grammar and cricket terminology, all notifications, alerts, messages and unusual states; record screenshots only with synthetic data. Check known app-owned commentary and results for factual fidelity. Unknown historical text, fan messages, custom-poll text, team/player names and administrator-authored material must remain original; check the applicable original-language notice. Treat unreviewed runtime or legacy strings as incomplete, not as passed.

## Human-operated assistive technology
Run separately with NVDA + Firefox or Chrome on Windows, VoiceOver + Safari on iPhone/macOS, and TalkBack + Chrome on Android where available. Record each actual combination and whether it passed; do not infer other combinations.
1. Start from a fresh browser profile and use only the screen reader/keyboard or gestures to select each language. Verify names, language pronunciation, focus and persistence.
2. Open sign-in, leave required fields empty and submit. Check validation announcement, focus, error recovery and Escape/back navigation.
3. Open and close navigation repeatedly, traverse live scorecard tables and partnership tables, and navigate to history, profiles, polls and account. Verify headings, landmarks, controls, focus order and focus return.
4. Verify live updates are understandable and not excessively repeated; check alerts, dialogs, dynamic errors and original-language notices. Repeat with reduced motion and zoom.
5. Record what was actually heard and each failure. A keyboard-only smoke is not a screen-reader pass.

## Physical-device push (Hindi and English)
Follow the detailed permission, isolated staging, event, language-switch and cleanup procedures in `HINDI_VALIDATION_RUNBOOK.md`. For each approved Android browser and supported iPhone/iPad installed web app, separately check permission and opt-in, wicket/result/prediction notifications, display copy, open destination, English/Hindi switch, separate-device preference, storage clearing/fallback and unregister. Record delivered/not delivered (not merely provider acceptance), event time, platform, failures and cleanup. Push can legitimately be suppressed by TTL, cooldown, state or platform restrictions.

## Combined real UI journey
This is distinct from `scripts/test-combined-journey-ui.py`, which uses mocked HTTP and WebSocket. Configure an isolated test match and use only test accounts. Because XP and challenges derive from recorded predictions and challenge activity, use real supported actions and wait for scoring; do not edit totals in the browser.
1. Sign in as a disposable fan; note current XP, level and current UTC challenge state. Make a valid prediction when the window is open.
2. As test administrator, configure a cycle custom poll with two distinct synthetic options. As the fan vote, reload, check the selected choice, verify the choices cannot be edited after the first vote, then remove the vote if appropriate. Do not use real poll text.
3. Let the isolated match record deliveries containing both batter identities. On analytics verify the recorded names, wicket partnership and score against the scorecard; legacy records without full pair identity must not acquire invented names.
4. Let the match complete/settle. Reopen the account and compare actual XP, level and daily challenge progress with recorded prediction/challenge actions and UTC date. Distinguish XP from contest points. Open private match history and verify the completed match. Visit team/player profiles and compare recent recorded statistics with the scorecard.
5. Repeat the flow in Hindi, check original poll text is unchanged and switch back to English. Sign out and ensure private information is not visible. Record cycle IDs, synthetic data, assertions, failures and cleanup without logging secrets.

## Original contest statement
Status: BLOCKED until the official complete statement and evaluator rules are supplied. For each requirement record exact quoted wording and source/version, implementation location, test procedure, actual result and evidence. Mark unverified claims as UNKNOWN. Compare latency/cadence and client-count targets only after the official wording and measurement method are known. Do not infer acceptance from local smoke tests.

## Result record (one per test)
- Test and scope / date / operator:
- App build or archive checksum:
- Device, OS, browser and screen-reader version (where relevant):
- Test data and setup (no secrets):
- Expected and observed behavior:
- Status: PASS / FAIL / BLOCKED / NOT RUN:
- Evidence location and follow-up:
