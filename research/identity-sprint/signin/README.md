# Sprint 5 · Sign in with Phil

Launch Start-Phil-Sign-In.command on the Mac. Keep your latest Sprint 4 Sepolia replacement backup and password available. The new temporary signer origin starts with fresh browser storage. On the iPad, restore the existing account through the signer using that backup, save and confirm the new replacement backup, and keep it as the current recovery file. This restore spends Sepolia test ETH. Compare the account address to the one recorded during Sprint 4.

1. In the signer tab choose **Open profile site**. This opens a separate website in a second tab.
2. Tap **Sign in with Phil** on the site. Switch back to the signer tab, compare the displayed requesting origin to the profile site's address bar, and tap **Approve sign-in**. Return to the site. Save a profile name and check token ownership.
3. Keep the profile tab open. In the signer tab choose **Rotate daily key** and confirm the testnet fee. Wait for the new epoch. The current recovery backup remains valid through this daily-only rotation.
4. On the original profile tab attempt to save a different name. It should ask you to sign in again. Authenticate with the new key; the same account and original saved name should reappear.

The Mac runs both servers. The independent site runs in its own process and origin with a separate read-only Ethereum provider. The signer pins that site's origin and browser window. The site verifies a versioned, expiring, single-use, browser-bound challenge with an Ethereum read call, then checks the current authority epoch on each protected action. Enrollment is identified by the test collection's account-derived token ID; ownership is tested separately. Login and profile edits use zero gas. Profile names are stored on the Mac under ~/.phil-sprint5-site; session cookies expire in 30 minutes and server restart signs everyone out. Epoch revocation takes effect when a change is visible to the site's Ethereum reader. A working reader is required for protected access.

Run PHIL_SITE=1 node sepolia/restart-test.cjs using the Sprint 4 fixture setup for the automated two-origin WebKit rehearsal. Physical iPad acceptance is tracked separately. These are test credentials and two temporary development origins.
