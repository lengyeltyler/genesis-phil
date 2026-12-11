"""REAL-CRYPTO differential fuzz: compiled SLH128sScratchStudy (on independent EVM) vs clean-room
Python verifier, over random mutations of valid inputs; plus a runtime opcode audit of the verifier."""
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
sys.path.insert(0, os.path.join(ROOT, 'tools'))
RESEARCH = os.environ.get('PHIL_RESEARCH', os.path.dirname(ROOT)).rstrip('/') + '/'
OUT = os.path.join(ROOT, 'out') + '/'
import sys, json, random
from evm import Chain
from abi import call
import slh
B = json.load(open(OUT + 'build.json'))['contracts']
names = {0xf0: 'CREATE', 0xf5: 'CREATE2', 0xf1: 'CALL', 0xf2: 'CALLCODE', 0xf4: 'DELEGATECALL', 0xff: 'SELFDESTRUCT',
         0x55: 'SSTORE', 0x54: 'SLOAD', 0x5d: 'TSTORE', 0x5c: 'TLOAD', 0xfa: 'STATICCALL', 0x3b: 'EXTCODESIZE', 0x3f: 'EXTCODEHASH',
         0x42: 'TIMESTAMP', 0x43: 'NUMBER', 0x31: 'BALANCE', 0x5a: 'GAS'}
code = bytes.fromhex(B['SLH128sScratchStudy']['runtime']); i = 0; seen = {}
while i < len(code):
    op = code[i]
    if op == 0xfe:            # INVALID marks start of metadata/data in solc output
        break
    if op in names: seen[names[op]] = seen.get(names[op], 0) + 1
    i += 1 + (op - 0x5f if 0x60 <= op <= 0x7f else 0)
print('verifier runtime state/call-related opcodes:', seen)
ch = Chain(); ver = ch.deploy(bytes.fromhex(B['SLH128sScratchStudy']['initcode']))
V = 'verify(bytes32,bytes32,bytes,bytes)'
truth = lambda r: r['ok'] and r['ret'][-1] == 1
sk, pk = slh.keygen(); msg = bytes(range(32)); ctx = b'Phil.PQ.Control.v1'
sig = slh.sign(msg, sk, ctx)
rng = random.Random(7); agree = disagree = accepted_mut = 0
cases = []
for t in range(150):
    p, m, s, c = bytearray(pk), bytearray(msg), bytearray(sig), bytearray(ctx)
    kind = rng.choice(['sig', 'sig', 'sig', 'pk', 'msg', 'ctx'])
    tgt = {'sig': s, 'pk': p, 'msg': m, 'ctx': c}[kind]
    j = rng.randrange(len(tgt)); tgt[j] ^= 1 << rng.randrange(8)
    cases.append((kind, bytes(p), bytes(m), bytes(s), bytes(c)))
cases += [('ctx255', pk, msg, slh.sign(msg, sk, b'x' * 255), b'x' * 255), ('ctx256', pk, msg, sig, b'x' * 256),
          ('empty-ctx', pk, msg, slh.sign(msg, sk, b''), b''), ('genuine', pk, msg, sig, ctx)]
for kind, p, m, s, c in cases:
    evm_ok = truth(ch.call(ver, call(V, p, m, s, c)))
    py_ok = slh.verify(m, s, p, c)
    agree += evm_ok == py_ok; disagree += evm_ok != py_ok
    if kind in ('ctx255', 'ctx256', 'empty-ctx', 'genuine'): print(' ', kind, 'evm', evm_ok, 'python', py_ok)
    elif evm_ok: accepted_mut += 1
print('differential cases: %d agree, %d disagree; mutated inputs accepted: %d' % (agree, disagree, accepted_mut))
