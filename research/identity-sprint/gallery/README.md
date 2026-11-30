# Sprint 7: two websites, one Sepolia identity

The gallery is a second relying party operated by the Phil project. It shares the published challenge format, browser transport, signer and chain reader with the original site. Its verifier, sessions and D1 profile storage are separate. An unaffiliated developer integrating from the specification remains a later interoperability test.

## Mac setup and physical acceptance

Use the Sprint 7 launcher from this research branch on the Mac used for Sprint 6. It installs the pinned dependencies, deploys the new gallery and updates the signer at its existing HTTPS origin. The launcher checks live configuration and prints the gallery address. Keep Terminal open for the later rotation. Use the same regular iPad Safari profile as Sprint 6. Keep the Sprint 6 recovery backup.

1. Visit the gallery address. Sign in with Phil. Check the gallery hostname in the approval prompt. Expect the existing account and epoch 5, and an empty gallery name. Save a gallery-only name and check ownership.
2. In a separate tab open the original profile bookmark and sign in fresh. Verify the original name. Leave both profile tabs open. Complete the next checks within 30 minutes so session expiry cannot explain a rejection.
3. Scan the rotation QR from Terminal. At the stable signer verify the account and epoch. Tap Rotate daily key once and confirm the Sepolia fee-paying operation. This publishes one daily key and submits one rotation using the configured Sprint 4 sponsor. Leave the recovery file alone. Confirm epoch 6 before proceeding. On an uncertain submission read the confirmed epoch before any retry.
4. On each still-open site try a profile edit before signing in again. Expect both sites to reject the old sessions. Sign in again at epoch 6 on both. Verify each original name, account and holder check. Record both results. Public receipts establish the rotation; the owner reports the browser checks.

If setup shows a different account, missing device key or unexpected epoch, stop before rotation and record the visible message. A fresh sign-in reads Sepolia without sending a transaction. The gallery does not need a recovery file or password.

## Integration contract

The gallery opens the exact configured signer origin with `/#gallery`. It receives `phil-ready` from that window, issues a browser-bound two-minute challenge and sends `phil-request`. The signer only accepts the configured gallery origin for that handshake. After explicit approval the gallery receives `phil-proof` for the matching nonce. It consumes its own request once, computes the shared challenge hash, and calls the custody account's validLogin at a block where the expected chain, collection and epoch were checked. It issues a gallery-only cookie and checks the epoch before every protected read or write. See hosted/test.cjs for database, replay and revocation checks and hosted/bookmark-test.cjs for the WebKit approval flow.

The signer and gallery use the same Cloudflare operator in this pilot. This is a single-account test on chain 11155111.
