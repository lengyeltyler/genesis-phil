# Phil local activity

For a test payment that waits for your decisions, use [Start-Phil-Guided.command](../../Start-Phil-Guided.command). Read [Guided transfer](#guided-transfer) first. The standard Activity viewer stays unsigned.

Double-click [Start-Phil-Activity.command](../../Start-Phil-Activity.command) in the Mac checkout. Alternatively run `node research/activity/view.cjs` from the repository root and open the printed loopback URL. Use Node 22.14.0 with the existing locked PQ-01 and PQ-07 dependencies. For a clean checkout, follow the two npm ci steps in [the lab setup](../pq-18/RELAY-LEDGER.md#reproduce). The launcher installs nothing.

Allow about a minute. A new [PQ-10 lab](../pq-10/README.md) creates test keys, deploys disposable contracts and funds them inside Hardhat on chain 31337. The deterministic deployment address may repeat on different runs. Never send funds there. The underlying lab signs its own test checkpoints. The standard Activity launcher exposes no operation signing or submission. For a separate automatic test payment, see [Fixed transfer](#fixed-transfer).

Follow the three setup screens or skip to the overview. The local worker starts independently of browser clicks. Computer, phone and offline device are illustrative labels for the three slots. No device is connected. Selecting a missing role shows which two remain under the contract policy. Choose **View wallet with this loss** to carry the scenario through the six views. Skipping setup or continuing without loss starts with all three available. It never tests signing, destroys a key or recovers a device. Replay setup uses the current snapshot. Relaunch to create fresh keys.

Select ETH, token or revocation to inspect one of three competing drafts. All use the same spending nonce. A nonce identifies the spending position that an operation would consume. A checked proof means the lab reviewed a draft and matched its digest to the local contract. It grants no approval. The page shows the account balance read during setup. For recorded examples of later stages see the [offline replay](../replay/README.md).

The viewer starts a separate fixed-purpose process. It receives selected public snapshot fields over IPC. GET serves the page, snapshot, pinned ethers browser bundle and replacement replay at a random local path. A single same-origin POST route accepts unsigned transfer review requests. Keep the URL private. This assumes a trusted local machine and trusted dependencies. The viewer sees no signer store, approval command, wallet connection or RPC endpoint. PQ-18 stays disconnected.

After the three fixed reviews the lab clears the SLH test key buffers and removes the temporary signer stores. The local chain remains in memory for custom reviews. A hard interruption could leave temporary files. The page labels the final snapshot and stops polling. Ctrl+C closes the listener, otherwise it stops after 15 minutes. An open page may retain the snapshot until closed. Relaunch for fresh data.

## Explore the wallet

- **Home** shows the setup balances, unsigned requests and availability in the current example. Select a draft to inspect it. Amounts on Home exclude fees. The detailed preview shows the fee separately.
- **Send** opens a page-only calculator after signer cleanup. Try **Use lab address**, enter 0.25 test ETH and choose **Review preview**. Select **Check proofs** to send the asset choice, recipient and raw amount to the loopback worker. Expand **Unsigned request details** for the digest and checkpoint. Choose **Rehearse two-of-three review** to practice inspecting the same request from two roles. Switch to raw token units or use **Max after fee** to test the limits. Edits invalidate the review. Clear or replay setup to discard entries. Custom reviews never join the three fixed drafts.
- **Requests** compares the successful outcome of each alternative using exact integer arithmetic. The worker reads the ETH balance, raw token balance, spending nonce and three enrolled public keys at one setup block. Review happens at later local checkpoints. Amounts assume the fixed lab recipients and fee beneficiaries. Network gas is separate from the wallet relay fee. No transfer is simulated or executed by this preview.
- **Activity** separates the current unsigned session from five [recorded operations](#recorded-activity). Select a step to inspect the evidence at that point.
- **Signers** identifies three distinct contract keys by their Keccak-256 fingerprints. The activity worker opts into three configured signers. Uncheck one to see two remain, then another to see approval stop. Reset to restore all three. Changes update Home, Requests and Recovery together. Reloading discards these page-local choices. This is local page state only. Configuration describes the run and cannot establish current access, separate devices or a recoverable backup.
- **Recovery** explains missing signers, ambiguous submissions, missing receipts and the scope of revocation. This is guidance only. No request goes back to the worker.

## Focused validation

On macOS the worker produced an initial account view, then prepared and reviewed each of three requests with zero approvals. Before the custom review route was added, the viewer served the page and snapshot and refused the bare root, POST, wrong Host, foreign Origin, cross-site fetch, sign path and extra query. Browser inspection covered all three detail views. These checks cover the new connection only. The 828 previously recorded PQ-18 checks were not repeated.

The overview run read 10 test ETH and 1,000,000 raw lab-token units. The browser showed the 1,010 wei ETH cost, the 999,000 remaining token units after a hypothetical transfer and zero asset movement for revocation. The original two-store exercise went from two available signers to one, then zero, then two after reset. The missing-receipt guidance opened. No approvals were collected.

The December 19 onboarding check opened all three signer stores and returned three reviewed unsigned drafts. The default workflow separately retained slots 0 and 2 and reviewed an ETH draft. Mixed setup and testing mode was refused. Browser checks covered all three hypothetical missing devices, the drop to one remaining signer after two losses, replay and skip. The surviving pairs were displayed, not asked to sign.

## Replace one phone

Open [Phil-Replacement.html](Phil-Replacement.html) directly or follow the recording link under **Recovery → A signer is missing**. The four steps replay a separate disposable run. Even if the deployment address repeats, the keys and chain state are separate from your activity session. The recording is an illustrative report, with no independent authentication.

To reproduce from the repository root, run `node research/activity/phone-lab.cjs` with the same dependencies. The driver uses a fresh in-process Hardhat chain, the existing TransferRevokeStudy contract and the PQ-09 encoders. It prints public observations only and leaves the embedded recording alone. Expect new key fingerprints, times and transaction hashes.

The computer and offline roles sign the proposal. The lab supplies proofs of possession for the proposed set and checks the original set remains enrolled while frozen. An early simulated finalization fails. After a simulated 48 hours the lab finalizes, checks the old key's retirement and compares the account and balances across three blocks. Two read-only calls use the same nonce invalidation request and computer signature, changing only the phone signature. The original key is retained for that negative control. No funds are spent by the wallet.

All roles share one host. The rehearsal assumes two working survivors. It does not establish access after physical device loss, recovery from fewer than two keys, interruption safety, public network behavior or an ability to move funds. The viewer cannot run the driver.

## Send preview boundaries

The page uses the locked PQ-01 ethers 6.17.0 browser bundle with SHA-384 subresource integrity for address checks and exact unit conversion. Updating ethers requires reviewing the bundle and its version and integrity pins. Mixed-case addresses require a valid checksum. Uniform-case addresses have no checksum protection. Zero, self and the lab token contract are excluded as destinations. No address lookup occurs.

ETH accepts up to 18 fractional digits. Tokens use whole raw units. The reviewed example for that asset supplies the relay fee and beneficiary. Max subtracts the ETH fee before allocating ETH. A token preview separately requires enough ETH for that fee. The displayed balances assume success without additional side effects. Recipient behavior, gas and transaction validity remain untested for custom entries.

Only use disposable test inputs. There is no submit route, browser storage of drafts, signing request, external RPC call or export for these entries. The signer scenario illustrates the threshold and cannot authorize the preview.

## Local unsigned proof review

The worker accepts one review at a time after cleanup. The viewer requires the exact loopback origin, a JSON body of at most 256 bytes and exactly the three fields in the order emitted by the page. Local processes can imitate a browser. Keep the URL private and use disposable addresses. The form has no route for setting fees, gas, a nonce or a signing command.

Each check advances the in-memory chain to a fresh block. PQ-10 prepares the request with lab policy and PQ-09 verifies the account, verifier and token proofs against that lab's own checkpoint. The worker requires the contract's transfer digest to match. The browser checks the returned transfer fields, spending nonce, account and balances against the preview before showing the result. Edits discard the result, including replies still in flight. A recheck can have a new validity window and digest.

This records a historical check. The same lab supplies the checkpoint and proofs. There is no independent chain trust, recipient verification, transfer simulation, approval, reservation, execution or finality. A digest identifies an unsigned request and cannot be used as a transaction receipt.

For a focused integration check, wait for the terminal to report unsigned review availability. In another terminal run `node research/activity/review-tests.cjs "$URL"` from the repository root with URL set to the printed loopback URL. On macOS the latest run matched three distinct fingerprints in each of three unsigned reviews, refused seventeen invalid requests and preserved the public snapshot. Browser checks covered 0.25 ETH, a fresh recheck, clearing on edit and the maximum token amount.

## Two-of-three rehearsal

After checking proofs in Send, choose **Rehearse two-of-three review**. Choose an available role, inspect the recipient, amount, relay fee, request window and digest, then mark the role reviewed. Choose another available role and compare the same request. With fewer than two available, the walkthrough stops. **Start over** clears the steps and **Exit rehearsal** returns to the proof result.

The worker derives the three ordered public key fingerprints from PQ-09's proved keys. The viewer checks all three against the initial wallet snapshot before offering the exercise. The role labels and checkmarks live only in this page. Changing availability, editing the transfer or asking for another proof discards progress. Role choices are never sent to the reviewer. The local endpoint refuses signer lists and approval counts.

In the macOS browser run, Computer and Phone showed identical request fields and digest for 0.125 test ETH. The page disabled reused, missing and extra roles, stopped at one available signer and cleared progress on recheck and edits. Both roles use the same historical review and screen. The exercise cannot verify independent possession, current validity or device isolation. It creates no approval receipts, signatures or transactions.

## Recorded activity

Open **Activity** or choose **View activity** from Home. The first panel counts fixed drafts and links back to the most recent checked Send preview while it remains valid in the page. Editing it or starting a new proof check clears that reference. No session history is persisted.

The history panel uses the [offline replay](../replay/README.md) data from December 8. Both viewers share the same public projection and SHA-256 pin on the PQ-10 transcript. No recorded transfer belongs to the current lab. Only observed steps appear. Awaiting receipt reports a submission with a hash and says nothing about the wider pending pool.

Try **Delivery unknown** and select Lab #2. Compare the transaction hash before and after local confirmation. Then choose **Revoked**. Lab #5 keeps the later receipt disappearance visible while you inspect the original revocation. The lab simulated a rollback. No Ethereum finality or live monitoring is implied.

On macOS the served projection matched all 21 transcript entries. Browser checks visited every step and all seven milestone filters, compared the lost-reply hash, verified the absence of a transaction hash at the unsigned step and checked that editing a custom preview cleared the session reference. The original transactions were not rerun.

## Fixed transfer

Double-click [Start-Phil-Transfer.command](../../Start-Phil-Transfer.command) on macOS or run `node research/activity/view.cjs --transfer` from the root. Launching immediately starts one automatic 1,000 wei test payment plus a 10 wei wallet relay fee. Use the same dependencies as Activity. Do not send funds to any displayed address.

The separate worker checks the Hardhat network, disabled forking, local chain 31337 and block zero before setup. It uses the original PQ-10 workflow with new temporary keys, its fixed ETH recipient and fee beneficiary, and the first spending slot. It checks those fields before returning automatic test confirmations for the reviewed digest. PQ-10 verifies the two SLH-DSA-SHA2-128s responses from slots 0 and 2, simulates the call, submits through a disposable relay and checks the receipt, transaction and wallet event. The worker compares all three balance changes and the spending nonce at the receipt block before closing the lab. The relay pays network gas separately.

The browser follows the latest step until you select one to inspect. **Show latest step** resumes following. Only the page and its public snapshot are readable. No browser command or custom Send entry can select the payment or trigger another one. Reloading reads the current run. Launching the command again creates a new chain. Ctrl+C stops the listener and lets the worker finish. A hard interruption can leave temporary files. Failed or uncertain results have no automatic retry. The listener expires after 15 minutes.

For the normal success path run `node research/activity/transfer-tests.cjs "$URL"` with the terminal's loopback URL after cleanup. This observes the completed run without starting another payment. On macOS two fresh runs reached local block 13, advanced the spending slot from 0 to 1 and debited 1,010 wei each. The browser run showed both key fingerprints, one consistent digest across all five steps and the same transaction hash after reload. The test checked the response fields, rejected twelve unexpected requests and verified an unchanged snapshot.

The test automates both roles on one host with a trusted local checkpoint. It provides no evidence of human approval, separate device custody, public finality or recovery after a crash. PQ-18 and the ordinary Send viewer remain disconnected from execution.

## Guided transfer

Double-click [Start-Phil-Guided.command](../../Start-Phil-Guided.command) in the Mac checkout. Alternatively run `node research/activity/view.cjs --guided` in a terminal from the repository root and open the printed local URL. The dependencies and fixed payment are the same as in [Fixed transfer](#fixed-transfer). Use a wide terminal so the confirmation line fits. Never type a password, private key or recovery phrase.

The browser displays progress only. Return to the launching Terminal for three separate decisions.

1. **SIGN-0**. Check the disposable wallet, recipient, 1,000 wei amount, 10 wei relay fee, key fingerprint and full request digest. To proceed, copy the entire SIGN-0 line from Terminal, paste it at the decision prompt and press Return.
2. **SIGN-2**. Compare the same payment and digest with the previous prompt. The signer fingerprint must be different. The checkpoint can advance. Use this prompt's own line to sign with the second test key.
3. **SUBMIT**. Review the local chain, full digest and 1,010 wei total again. Only this last line permits local submission. After that decision, closing the window cannot recall the transaction. Check the receipt and balance changes in the browser.

Press Return on an empty line to cancel before submission. A mismatch or 90 seconds without an answer also stops the run. The worker checks the exact action, full digest and fresh prompt token. The token is confined to terminal IPC and never goes to the web page. Refreshing the browser does not start a new prompt or reset its deadline. Closing the browser alone leaves the terminal running. Ctrl+C stops the viewer. On a hard interruption check for leftover temporary stores.

The automated [fixed transfer](#fixed-transfer) remains a separate launcher. Both modes use a single computer, a trusted local chain and ephemeral credentials. The guided flow rehearses human decisions but cannot establish independent custody. It never signs a custom Send request. PQ-18 remains isolated.

Run `node research/activity/decision-tests.cjs` for synthetic decision checks. The existing `transfer-tests.cjs` also works on a completed guided run. In terminal-driven macOS checks, the guided payment passed the five-stage and twelve-refusal checks. A separate run cancelled after both signatures, retained the signed step with no transaction hash and removed the temporary stores. A third run expired at the first 90-second prompt with zero signatures, no transaction hash and successful cleanup. Five POST attempts during that wait were refused. The automatic mode still passed its original viewer check. The browser showed the first prompt's waiting state and the cancellation outcome. These were scripted inputs, not an independent user study.
