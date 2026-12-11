# Phil physical offline rehearsal — preparation kit

Status: prepared, physical rehearsal NOT started. The user has no separate computer available yet. This kit is a public-data preflight, not a wallet or complete signing application. It creates no keys and cannot move funds.

## Available now

The kit contains three control-message encoding vectors, 14 published NIST SHA2-128s verification samples, and pinned JavaScript libraries. It can check that a separate computer runs the intended verifier and encodings without installing packages or contacting a service. It does not contain Node.js itself, a live account, current signing requests, encrypted backups or private keys.

The current Mac passed all 17 public-data checks using Node 22.14.0 on macOS/arm64. That result does not establish offline-device readiness. Windows/Linux compatibility has not been tested. The bundled dependencies are copied from the prior pinned research installation; SHA-256 hashes detect changes relative to this kit, not trustworthiness of the software supply chain.

## When a spare computer becomes available

1. Tell Codex its operating system and whether a USB drive is available. We will select the appropriate Node runtime and transfer instructions. Do not install an unknown runtime or buy hardware merely to complete this step.
2. Prepare the runtime and transfer the extracted kit while the computer is still being set up. Verify the archive checksum against the copy displayed on the coordinator. The kit already includes its JavaScript packages; `npm install` is not needed on the disconnected machine.
3. Disconnect Ethernet and disable Wi-Fi, Bluetooth networking, mobile tethering and other network interfaces on the separate computer. The coordinator stays online. Physical disconnection and interface checks require the operator; this program cannot certify an air gap.
4. On the separate computer, open a terminal in the extracted kit folder and run:

   ```sh
   node preflight.mjs
   ```

   Expect PASS, 3 ABI vectors, 2 valid NIST signatures and 12 rejected invalid signatures. No key is generated. Record operating system, Node version, device label, interface state and output in `REHEARSAL-RECORD.md`.
5. Return only this public result to the coordinator. A public PASS result is the first physical milestone. Stop here until we prepare the actual signing session and review display for that device.

## Subsequent signing ceremony — planned, not yet available in this kit

The PQ-03 worker is a simulation component, not a user-facing offline signer. Before a physical key ceremony, it needs an explicit local confirmation screen, independent public account/profile verification, safe local password entry and backup handling for the selected device. Do not manually feed private material into chat or the coordinator to work around this gate.

Once those pieces are tested:

1. Start a fresh local no-assets coordinator session on chain 31337. It must stay running through the ceremony; public account metadata and time-window requests are generated for that session, not reused from previous reports.
2. Generate fresh rehearsal keys on their intended devices. Export public keys only. Create and restore an encrypted test backup on the offline device before relying on its key. Passwords and backup files stay local; never upload them to chat. Production keys are excluded.
3. Compare the full account address, chain, profile/codehash, ordered key set and proposed change over an independent trusted reference. A digest and request supplied by the same coordinator do not authenticate one another. Confirm exactly what the offline device displays before signing.
4. Transfer the public request to the offline signer and return only its public signature response. Verify the response independently on the coordinator. Perform a deliberate stale-digest/request mismatch test and ensure the signer refuses it.
5. Collect the second approval and all three new-key possession proofs, submit the proposal locally, observe the freeze flag, demonstrate rejection before the delay, advance only the local test clock, then finalize the exact proposal and read back keys/epoch/retirement state.
6. Preserve test backups until completion and reset the lab after recording results. Simulated chain-time advancement is not a real 48-hour operational delay or a finality test.

One spare offline computer is enough to test a physical offline signing/restore path. It does not demonstrate that all three keys have independent custody. A full one-device-loss recovery claim needs independently controlled surviving signer setups; putting both recovery keys on one machine does not provide that evidence.

## Boundaries

No production funds, live wallets, public deployments or existing user secrets. Preflight success does not prove hardware integrity, trusted display, safe USB transfer, absence of malware, reliable backup encryption, authenticated chain state, chain finality or independent key custody. The files have no network calls, but this kit does not enforce an OS network sandbox.

Keep the established production gates: independent cryptographic/contract review, wider verifier fuzzing, a real worst-case gas bound, and transfer/fee implementation tests. Claude has not reviewed this kit.
