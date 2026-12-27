# Real-device PWA and notification verification — not yet performed

This is a staging checklist, not a record of completed tests. Real devices and a reachable HTTPS deployment were not available in the local development environment.

## Prerequisites
- Deploy a reviewed build and migrations to a staging HTTPS origin. Confirm the API, simulator, outbox and push worker are supervised and that the matching VAPID keys are set in the correct services. Do not paste keys, tokens or subscription endpoints into reports.
- Use disposable fan accounts and obtain permission before enabling notifications on shared devices. The current implementation supports independently opted-in wicket and completed-match result alerts; prediction-opportunity alerts are not implemented. Both alert types still require real-device testing.
- Record device model, OS version, browser/version, installation method, test date and pass/fail observations without personal data. Browser support and OS settings vary.

## Exercise on each supported device/browser
1. Open the staging site online; inspect the simulated match and confirm connection status. Install using the browser's supported installation flow. On iOS/iPadOS follow the platform's current Home Screen and Web Push requirements.
2. Relaunch the installed app, sign in as a disposable fan, and open Alerts. Confirm that permission is requested only after pressing Enable. Test denial and later revocation from browser/OS settings; confirm the app handles each case without claiming delivery.
3. Grant permission, subscribe and observe a real simulated wicket while the push worker is running. Record whether a notification appears while the app is foregrounded, backgrounded and closed where supported. Delivery can be delayed, missing or duplicated; provider acceptance alone is not proof of display.
4. Tap a notification and verify that it opens/focuses the same-origin app. Remove this device and verify that it no longer receives new alerts; test pausing alerts on all devices using a second test device if available. Signing out alone does not unsubscribe.
5. Online, open the match scorecard so the public response is saved. Disconnect network and reload the installed app; confirm the saved scorecard is labelled offline/stale. Predictions, authentication, personal history and chat must not appear available offline from a cached private response. Restore the network and confirm live state returns.
6. Deploy an updated staging build; confirm service worker and app update after reload and preserve the explicit offline labels. Check narrow and wide orientations, keyboard/focus behavior and that there is no horizontal overflow.
7. Review device/account subscriptions and remove test subscriptions. Confirm server-side cleanup and any intended data retention. Re-enable the network and revoke OS permission if appropriate.

## Report
For each check, include actual observation, pass/fail, timestamps and any failure symptoms. Record environmental limitations rather than marking an unsupported case as passed. Include whether real provider delivery, OS display, notification click, removal, offline privacy and update behavior were individually verified. Do not include credentials, VAPID keys, account passwords, push endpoint URLs or personal screenshots.

### Recording template (one row per actual device and browser)

| Date | Device / OS / browser | Install | Permission grant / deny / revoke | Wicket displayed / tapped | Unsubscribe | Offline privacy | Update / reconnect | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Not tested | — | — | — | — | — | — | — | Awaiting HTTPS staging and a physical device. |

Do not mark a case passed from an emulator, mocked push or successful provider API response alone. Run the read-only staging smoke script described in `FEATURE_VERIFICATION.md` before device testing; it is not a substitute for this checklist.

### Match-result alert checks (not yet performed)
- [ ] With a newly registered device and only wicket alerts enabled, complete a simulated match and verify result alerts remain off by default.
- [ ] Explicitly enable result alerts, complete a match and check reception on each supported device/browser, including iOS Home Screen where applicable.
- [ ] Pause result alerts, complete a match, then re-enable: confirm that the earlier match does not generate a late result alert. Wicket preference should remain unchanged.
- [ ] Check unsubscribe, sign-out/shared-device warnings, offline/reconnect and duplicate/delayed delivery behavior. Do not treat provider acceptance as proof of display.
