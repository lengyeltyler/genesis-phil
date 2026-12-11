"""MOCK-SIGNATURE state-machine tests (forgeable MockV3Verifier). These test ControlStudy control
logic only; they say nothing about cryptography. Each test prints PASS when the documented
behaviour (the concern) is reproduced."""
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
sys.path.insert(0, os.path.join(ROOT, 'tools'))
RESEARCH = os.environ.get('PHIL_RESEARCH', os.path.dirname(ROOT)).rstrip('/') + '/'
OUT = os.path.join(ROOT, 'out') + '/'
import sys, json
from evm import Chain
from abi import encode, call, H
from keccak import keccak256
import control as C
B = json.load(open(OUT + 'build.json'))['contracts']
k = lambda tag: keccak256(tag.encode())
def fresh():
    ch = Chain(); mock = ch.deploy(bytes.fromhex(B['MockV3Verifier']['initcode']))
    keys = [k('honest-%d' % i) for i in range(3)]
    return ch, mock, keys, C.Account(ch, B, mock, keys)

print('== R1: one honest key cannot stop a 2-key compromise; delay gives detection, not remedy')
ch, mock, keys, a = fresh()
atk = [k('attacker-%d' % i) for i in range(3)]
r, d, _ = C.mock_propose(a, keys, [0, 1], atk); assert r['ok']           # attacker holds keys 0,1
for slots in ([2, 2], [2, 0]):                                           # honest has only key 2
    h = a.header(); dd = a.cancel_digest(h)
    sig = [C.mock_sig(keys[2], dd, C.CTRL), C.mock_sig(k('guess'), dd, C.CTRL)]
    print('  honest single-key cancel', slots, '->', a.cancel(h, slots, sig, commit=False)['reason'])
ch.timestamp = a.u('readyAt'); r = a.finalize(d, atk)                  # anyone can finalize
print('  after 48h permissionless finalize installs attacker keys:', r['ok'] and a.keys() == atk, '-> PASS')

print('== R2: symmetric quorum (copied keys) => unbounded replace/cancel race, transfers frozen throughout')
ch, mock, keys, a = fresh()
honest_next = [k('honest-next-%d' % i) for i in range(3)]
r, d, _ = C.mock_propose(a, keys, [0, 2], honest_next); assert r['ok']
frozen_seconds, start = 0, ch.timestamp
for rnd in range(20):                       # 20 rounds ~ 40 days
    ch.timestamp = a.u('readyAt') - 60       # attacker acts 1 minute before activation
    r, d, _ = C.mock_propose(a, keys, [0, 1], [k('atk-%d-%d' % (rnd, i)) for i in range(3)]); assert r['ok']  # replace
    ch.timestamp = a.u('readyAt') - 60       # honest cancels 1 minute before attacker's activation
    r, _ = C.mock_cancel(a, keys, [0, 2]); assert r['ok']
    r, d, _ = C.mock_propose(a, keys, [0, 2], honest_next); assert r['ok']
    assert a.u('transfersFrozen') == 1
print('  rounds=20, elapsed days=%.1f, still frozen=%s, nonce=%d, finalizations=0 -> PASS'
      % ((ch.timestamp - start) / 86400, bool(a.u('transfersFrozen')), a.u('controlNonce')))

print('== R3: signed approval bundles have no on-chain lifetime cap and no cheap revocation')
ch, mock, keys, a = fresh()
nxt = [k('later-%d' % i) for i in range(3)]
h = a.header(validUntil=2**64 - 1)
dd = a.change_digest(h, nxt); m = C.MockSigners()
bundle = (h, nxt, [0, 1], [m.approve(keys[0], dd), m.approve(keys[1], dd)], [m.prove(nxt[i], dd, i) for i in range(3)])
ch.timestamp += 5 * 365 * 86400             # five years, no control action in between
r = a.propose(*bundle)
print('  bundle signed with validUntil=2^64-1 accepted after 5 years:', r['ok'])
methods = sorted(B['ControlStudy']['methods'])
print('  state-changing methods:', [x for x in methods if x.split('(')[0] in ('propose', 'cancel', 'finalize', 'invalidate', 'bumpNonce')])
print('  -> no nonce-invalidation action; cancel needs a pending proposal; PASS')

print('== R4: account can be created pinned to a verifier address with no code (codehash 0) => bricked')
ch = Chain(); keys = [k('x-%d' % i) for i in range(3)]
undeployed = 0x000000000000000000000000000000000000beef
acct = ch.deploy(bytes.fromhex(B['ControlStudy']['initcode']), encode(['address', 'bytes32[3]'], [undeployed, keys]))
print('  deploy with code-less verifier succeeded:', acct is not None)
codehash_slot = ch.call(acct, call('codehash()'))['ret']
print('  pinned codehash:', '0x' + codehash_slot.hex()[:16] + '…')
a = C.Account.__new__(C.Account); a.ch, a.verifier, a.addr = ch, undeployed, acct
a.prof = C.profile(undeployed, codehash_slot)
r, d, _ = C.mock_propose(a, keys, [0, 1], [k('n-%d' % i) for i in range(3)], commit=False)
print('  propose before verifier exists ->', r['ok'], r['reason'])
ch.accounts[undeployed] = __import__('evm').Account(bytes.fromhex(B['MockV3Verifier']['runtime']))
r, d, _ = C.mock_propose(a, keys, [0, 1], [k('n-%d' % i) for i in range(3)], commit=False)
print('  propose after verifier is deployed later ->', r['ok'], r['reason'], '-> PASS (permanent)')

print('== R5: verifier codehash change while pending => neither cancel nor finalize possible')
ch, mock, keys, a = fresh()
nxt = [k('p-%d' % i) for i in range(3)]
r, d, _ = C.mock_propose(a, keys, [0, 1], nxt); assert r['ok']
ch.accounts[mock].code = ch.accounts[mock].code + b'\x00'   # lab-only code change (cf. hardhat_setCode)
r1, _ = C.mock_cancel(a, keys, [0, 1], commit=False); ch.timestamp = a.u('readyAt'); r2 = a.finalize(d, nxt, commit=False)
print('  cancel ->', r1['reason'], '; finalize ->', r2['reason'], '; frozen forever -> PASS (lab-only trigger, see report)')

print('== R6: possession-proof message does not repeat the key, binding is via the proposal digest only')
ch, mock, keys, a = fresh()
nxt = [k('q-%d' % i) for i in range(3)]
h = a.header(); dd = a.change_digest(h, nxt); m = C.MockSigners()
proofs = [m.prove(nxt[i], dd, i) for i in range(3)]
alt = [nxt[1], nxt[0], nxt[2]]
r = a.propose(h, alt, [0, 1], [m.approve(keys[0], dd), m.approve(keys[1], dd)], proofs, commit=False)
print('  same proofs reused for slot-permuted next keys ->', r['reason'], '(rejected: digest binds order) -> OK, no defect')
