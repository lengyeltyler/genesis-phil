"""Gas as an exact function of WOTS chain steps, and a worst-case bound for the 5-signature proposal."""
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
sys.path.insert(0, os.path.join(ROOT, 'tools'))
RESEARCH = os.environ.get('PHIL_RESEARCH', os.path.dirname(ROOT)).rstrip('/') + '/'
OUT = os.path.join(ROOT, 'out') + '/'
import sys, json
from evm import Chain
from abi import call
import slh
R = RESEARCH
B = json.load(open(OUT + 'build.json'))['contracts']
ch = Chain(); ver = ch.deploy(bytes.fromhex(B['SLH128sScratchStudy']['initcode']))
V = 'verify(bytes32,bytes32,bytes,bytes)'
pf = json.load(open(R + 'pq-01/results/public-fixtures.json'))
msg, ctx = bytes.fromhex(pf['message']), bytes.fromhex(pf['context'])
rows = []
def measure(pk, m, sig, c):
    data = call(V, pk, m, sig, c)
    r = ch.transact(ver, data); assert r['ok'] and r['ret'][-1] == 1
    z = data.count(0); intr = 21000 + 4 * z + 16 * (len(data) - z)
    steps = slh.wots_steps(b'\x00' + bytes([len(c)]) + c + m, sig, pk)
    rows.append((steps, r['gas_used'] - intr, z))
for s in pf['samples']:
    measure(bytes.fromhex(s['pk']), msg, bytes.fromhex(s['sig']), ctx)
sk, pk = slh.keygen()
for i in range(4):
    m = bytes([i]) * 32
    measure(pk, m, slh.sign(m, sk, ctx), ctx)
xs = [r[0] for r in rows]; ys = [r[1] for r in rows]
nx = len(xs); mx = sum(xs) / nx; my = sum(ys) / nx
b = sum((x - mx) * (y - my) for x, y in zip(xs, ys)) / sum((x - mx) ** 2 for x in xs); a0 = my - b * mx
res = max(abs(y - (a0 + b * x)) for x, y in zip(xs, ys))
print('samples', nx, 'steps range', min(xs), max(xs))
print('execution gas = %.1f + %.4f * steps   (max residual %.1f gas)' % (a0, b, res))
worst = 7 * 510
mean_steps = 7 * (240 + 45 - 22.5)       # rough mean, for context only
print('one verification, execution only: observed max %d; at 3570 steps (max possible) %.0f' % (max(ys), a0 + b * worst))
# 5-signature proposal bound: measured real proposal + worst-case step increase + worst calldata
real = json.load(open(OUT + 'real_flow_public.json'))
print('per-step marginal gas ~%.1f; synthetic PQ-02 used 3675 steps/verification (> 3570 max)' % b)

# ---- end-to-end bound for propose (2 approvals + 3 possession proofs)
import control as C
old = [slh.keygen() for _ in range(3)]; new = [slh.keygen() for _ in range(3)]
a = C.Account(ch, B, ver, [p for _, p in old]); npk = [p for _, p in new]
h = a.header(); d = a.change_digest(h, npk)
appr = [slh.sign(d, old[s][0], C.CTRL) for s in (0, 1)]
prf = [slh.sign(C.possession(d, i), new[i][0], C.POP) for i in range(3)]
data = call('propose(%s,bytes32[3],uint8[2],bytes[2],bytes[3])' % C.HDR, C.htuple(h), npk, [0, 1], appr, prf)
r = a.propose(h, npk, [0, 1], appr, prf); assert r['ok']
S = sum(slh.wots_steps(b'\x00' + bytes([len(C.CTRL)]) + C.CTRL + d, s, old[i][1]) for i, s in enumerate(appr)) + \
    sum(slh.wots_steps(b'\x00' + bytes([len(C.POP)]) + C.POP + C.possession(d, i), s, new[i][1]) for i, s in enumerate(prf))
zeros = data.count(0)
bound = r['gas_used'] + b * (5 * worst - S) + 12 * zeros + 5 * (res + 200)
print('real proposal gas %d, calldata %d bytes (%d zero), total WOTS steps %d (max %d)' % (r['gas_used'], len(data), zeros, S, 5 * worst))
print('worst-case proposal bound ~= %.0f gas  (EIP-7825 cap 16,777,216; headroom %.0f)' % (bound, 16777216 - bound))
p = [0] * 481
# probability context: per layer, steps = c + 45 - digitsum(c), c = sum of 32 uniform(0..15) complements
import random
rng = random.Random(1); tot = []
for _ in range(20000):
    t = 0
    for layer in range(7):
        c = sum(15 - rng.randrange(16) for _ in range(32)); t += c + 45 - ((c >> 8) + ((c >> 4) & 15) + (c & 15))
    tot.append(t)
tot.sort(); mean = sum(tot) / len(tot)
print('honest-signature model: mean steps/verification %.0f, 99.99th pct %d' % (mean, tot[int(.9999 * len(tot))]))
