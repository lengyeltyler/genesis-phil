// PQ-17 offline recovery CLI. Interactive only. Never signs, broadcasts, deletes or reconstructs.
'use strict';
const R = require('./recovery.cjs'), { askSecret } = require('../pq-13/secret.cjs'), readline = require('node:readline/promises');
async function confirm(prompt) { const rl = readline.createInterface({ input: process.stdin, output: process.stdout }); try { return await rl.question(prompt); } finally { rl.close(); } }
async function main() {
  if (process.argv.includes('--help')) {
    console.log('node research/pq-17/recover.cjs /absolute/session-directory\n' +
      'Read-only review first. Only locks whose owners are proven stopped on THIS host (same host/boot/PID namespace,\n' +
      'and the PID absent or now a different process instance) can be moved into recovery-evidence/, after typing the\n' +
      'exact plan confirmation. Legacy, foreign, malformed, unverifiable or active owners are refused.');
    return;
  }
  if (!process.stdin.isTTY) throw new Error('interactive terminal required');
  const dir = process.argv[2];
  const g = R.reviewGuard(dir);
  if (g.present) {
    console.log(JSON.stringify({ recoveryGuard: g }, null, 2));
    if (!g.canTakeOver) { console.log('A recovery guard is present and its owner is not proven stopped (' + g.status + '). Nothing was changed.'); return; }
    const typed = await confirm('An interrupted recovery/start left this guard. To move it into evidence, type ' + g.approval + ': ');
    console.log(JSON.stringify(R.takeoverGuard(dir, g.hash, typed), null, 2));
  }
  const password = await askSecret('Lab unlock password for offline verification: '), plan = R.inspect(dir, password);
  console.log(JSON.stringify(plan, null, 2));
  if (!plan.canQuarantine) { console.log('No lock changes are permitted. Resolve the reported conditions without deleting saved state.'); return; }
  const typed = await confirm('To move these proven-stopped locks into evidence, type QUARANTINE ' + plan.id + ': ');
  console.log(JSON.stringify(R.quarantine(dir, password, plan.id, typed), null, 2));
}
main().catch(err => { console.error('Recovery refused: ' + err.message); process.exitCode = 1; });
