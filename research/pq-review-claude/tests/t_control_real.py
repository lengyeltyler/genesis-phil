"""REAL-CRYPTO test: compiled ControlStudy + compiled SLH128sScratchStudy on the independent EVM,
with signatures from the clean-room Python FIPS 205 signer (not noble). Also checks the published
signing vectors with an independently written encoder."""
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
sys.path.insert(0, os.path.join(ROOT, 'tools'))
RESEARCH = os.environ.get('PHIL_RESEARCH', os.path.dirname(ROOT)).rstrip('/') + '/'
OUT = os.path.join(ROOT, 'out') + '/'
import sys, json, os, time
from evm import Chain
from abi import call
import control as C, slh
R = RESEARCH
B = json.load(open(OUT + 'build.json'))['contracts']

# 1. Published vectors vs independent encoder
vec = json.load(open(R + 'pq-03/results/signing-vectors.json'))
for v in vec:
    env, h = v['environment'], {k: (bytes.fromhex(x[2:]) if isinstance(x, str) and x.startswith('0x') else int(x)) for k, x in v['header'].items()}
    keys = [bytes.fromhex(k[2:]) for k in env['keys']]; prof = bytes.fromhex(env['profile'][2:]); acct = int(env['account'], 16)
    if v['name'] == 'cancel':
        d = C.cancel_digest(int(env['chain']), acct, prof, keys, h)
    else:
        d = C.change_digest(int(env['chain']), acct, prof, keys, h, [bytes.fromhex(k[2:]) for k in v['next']])
    ok = d.hex() == v['digest'][2:]
    if 'proofs' in v:
        ok &= all(C.possession(d, i).hex() == p[2:] for i, p in enumerate(v['proofs']))
    print('vector', v['name'], 'independent encoder matches:', ok); assert ok

# 2. Real-signature propose -> freeze -> finalize, slot 0 unavailable
ch = Chain()
ver = ch.deploy(bytes.fromhex(B['SLH128sScratchStudy']['initcode']))
t0 = time.time()
old = [slh.keygen() for _ in range(3)]; new = [slh.keygen() for _ in range(3)]
opk = [pk for _, pk in old]; npk = [pk for _, pk in new]
a = C.Account(ch, B, ver, opk)
h = a.header()
d = a.change_digest(h, npk)
assert a.view('changeDigest(%s,bytes32[3])' % C.HDR, C.htuple(h), npk) == d, 'contract digest != independent digest'
appr = [slh.sign(d, old[s][0], C.CTRL) for s in (1, 2)]
proofs = [slh.sign(C.possession(d, i), new[i][0], C.POP) for i in range(3)]
print('signed 5 with clean-room signer in %.0fs' % (time.time() - t0))
# negative: approval signed under the possession context must fail
bad = a.propose(h, npk, [1, 2], [slh.sign(d, old[1][0], C.POP), appr[1]], proofs, commit=False)
print('approval under wrong context rejected:', not bad['ok'], bad['reason']); assert bad['reason'] == 'signature'
# negative: proofs swapped between slots must fail
bad = a.propose(h, npk, [1, 2], appr, [proofs[1], proofs[0], proofs[2]], commit=False)
print('possession proofs swapped between slots rejected:', not bad['ok'], bad['reason']); assert bad['reason'] == 'signature'
# negative: truncated / extended signature
bad = a.propose(h, npk, [1, 2], [appr[0][:-1], appr[1]], proofs, commit=False); assert bad['reason'] == 'signature'
bad = a.propose(h, npk, [1, 2], [appr[0] + b'\x00', appr[1]], proofs, commit=False); assert bad['reason'] == 'signature'
print('7855- and 7857-byte approvals rejected: True')
r = a.propose(h, npk, [1, 2], appr, proofs)
print('propose ok=%s gas=%d (PQ-03 recorded 8,337,540 with different random signatures)' % (r['ok'], r['gas_used'])); assert r['ok']
st = a.state(); assert st['frozen'] == 1 and st['pending'] == d and st['nonce'] == 1
ch.timestamp = st['readyAt'] - 1
assert a.finalize(d, npk, commit=False)['reason'] == 'delay'
ch.timestamp = st['readyAt']
r = a.finalize(d, npk)
print('finalize ok=%s gas=%d (PQ-03 recorded 132,766)' % (r['ok'], r['gas_used'])); assert r['ok']
st = a.state(); assert st['keys'] == npk and st['epoch'] == 1 and st['frozen'] == 0
print('retired old keys:', [int.from_bytes(a.view('retired(bytes32)', pk), 'big') for pk in opk])
# replay of the already-used approvals after activation must fail (epoch/config/nonce moved)
assert not a.propose(h, npk, [1, 2], appr, proofs, commit=False)['ok']
print('replay after activation rejected: True')
json.dump({'old': [o[1].hex() for o in old], 'new': [x[1].hex() for x in new], 'digest': d.hex()}, open(OUT + 'real_flow_public.json', 'w'))
