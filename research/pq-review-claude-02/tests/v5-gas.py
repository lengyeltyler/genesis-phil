"""Claude review 02: execution gas of the masked PQ-05 verifier vs the 3,000,000 staticcall budget
used by TransferStudy/TransferRevokeStudy. Independent EVM (validated in review 01 against Hardhat
receipts); linear fit in WOTS steps; extrapolated to the 510-step/layer maximum. Estimate, not proof."""
import sys, os, json
# Reuses the independent EVM/SLH toolkit from review 01 (research/pq-review-claude/tools).
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'pq-review-claude', 'tools'))
from evm import Chain
from abi import call
import slh
# usage: python3 -I v5-gas.py <build.json from compile_local.cjs incl. SLH128sV5Study> <pq-01/results/public-fixtures.json>
B = json.load(open(sys.argv[1]))['contracts']; fixtures = json.load(open(sys.argv[2]))
ch = Chain(); ver = ch.deploy(bytes.fromhex(B['SLH128sV5Study']['initcode']))
V = 'verify(bytes32,bytes32,bytes,bytes)'; rows = []
def measure(pk, m, sig, c):
    data = call(V, pk, m, sig, c); r = ch.transact(ver, data); assert r['ok'] and r['ret'][-1] == 1
    z = data.count(0); intr = 21000 + 4 * z + 16 * (len(data) - z)
    rows.append((slh.wots_steps(b'\x00' + bytes([len(c)]) + c + m, sig, pk), r['gas_used'] - intr))
msg, ctx = bytes.fromhex(fixtures['message']), bytes.fromhex(fixtures['context'])
for s in fixtures['samples']: measure(bytes.fromhex(s['pk']), msg, bytes.fromhex(s['sig']), ctx)
sk, pk = slh.keygen()
for i, c in enumerate([b'Phil.PQ.Transfer.v1', b'Phil.PQ.SpendRevoke.v1', b'Phil.PQ.Transfer.v1', b'Phil.PQ.Control.v2']):
    m = bytes([i + 7]) * 32; measure(pk, m, slh.sign(m, sk, c), c)
xs, ys = [r[0] for r in rows], [r[1] for r in rows]; n = len(xs); mx, my = sum(xs) / n, sum(ys) / n
b = sum((x - mx) * (y - my) for x, y in zip(xs, ys)) / sum((x - mx) ** 2 for x in xs); a = my - b * mx
res = max(abs(y - (a + b * x)) for x, y in zip(xs, ys)); worst = a + b * 3570
out = {'samples': n, 'steps_range': [min(xs), max(xs)], 'fit': {'intercept': round(a), 'per_step': round(b, 2), 'max_residual': round(res)},
       'observed_max_exec_gas': max(ys), 'extrapolated_worst_exec_gas_3570_steps': round(worst), 'staticcall_budget': 3000000,
       'headroom_at_worst': round(3000000 - worst), 'note': 'top-level execution gas (intrinsic removed); callee cost inside staticcall is comparable; estimate only'}
print(json.dumps(out, indent=1)); os.makedirs(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'results'), exist_ok=True)
json.dump(out, open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'results', 'v5-gas.json'), 'w'), indent=1)
