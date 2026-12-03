# Sprint 6 — returning to Phil on Sepolia

This private pilot is scoped to the single Sprint 5 account and collection in settings.cjs. Each site uses its own HTTPS origin. The profile checks ML-DSA-44 sign-in proofs and the current Sepolia epoch. D1 holds the existing profile name, short-lived challenges and sessions. The signer holds the daily key in the iPad Safari origin’s IndexedDB. Ordinary sign-in uses read-only Sepolia RPC. Losing the signer’s website data requires recovery again.

## One-time setup

1. Start `Start-Phil-Hosted.command` on the Mac used for Sprint 5. It needs the existing local profile record, Node 22, Git, npm, Python, cloudflared and the previously configured local Sepolia sponsor. Use the Cloudflare account intended for this pilot. Wrangler may ask you to authorize it and choose a workers.dev subdomain. Setup creates two Workers and one D1 database. Rerunning preserves any profile name already in the database.
2. At the prompt paste the exact deployed signer URL printed by Wrangler. The launcher checks the signer against Sepolia, checks the profile configuration, prints the profile bookmark and then shows the iPad pairing QR. The QR grants temporary access to the Mac recovery relay. Treat it as private.
3. Use normal Safari on the iPad. Scan the QR and choose the current Sprint 5 replacement backup and its password. Choose a new password, download the Sprint 6 replacement backup, then reselect the downloaded file to confirm. Activating it replaces the two keys on the existing account using Sepolia test ETH. Confirm the same account and the next epoch (5 if starting at 4).
4. Tap **Open profile site**, bookmark that page and tap **Sign in with Phil**. Approve on the signer and return to the profile. Confirm the original name and current holder. Keep the replacement file and its password.
5. Shut down the Mac and close both iPad tabs. The next day open the profile bookmark in the same Safari profile. Sign in, approve and check the saved name and current holder again. Record the epoch, name-preserved result and Mac-off result in the sprint log. Keep the name, pairing link, backups and passwords out of GitHub.

If a submission is interrupted, open the stable signer, read the epoch and check whether the pending daily key is active before retrying. If an RPC or Cloudflare check fails before the QR, rerun the launcher. Deployment alone does not rotate keys.

## Checks

Run `node hosted/test.cjs` from the identity-sprint directory after installing the mobile and parent dependencies and setting PHIL_NOBLE_SRC to the pinned noble checkout. The test builds both Workers and the browser signer, then exercises the Worker handlers against SQLite and simulated Sepolia responses. Physical acceptance requires the two iPad visits above.
