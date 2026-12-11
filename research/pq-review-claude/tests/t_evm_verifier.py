"""Executes the compiled PQ verifiers on the independent EVM and compares with recorded results."""
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
sys.path.insert(0, os.path.join(ROOT, 'tools'))
RESEARCH = os.environ.get('PHIL_RESEARCH', os.path.dirname(ROOT)).rstrip('/') + '/'
OUT = os.path.join(ROOT, 'out') + '/'
import sys, json, time
from evm import Chain
from abi import call
R = RESEARCH
B = json.load(open(OUT + 'build.json'))['contracts']
ch = Chain()
dep = lambda n, args=b'': ch.deploy(bytes.fromhex(B[n]['initcode']), args)
scratch, vec, stress = dep('SLH128sScratchStudy'), dep('SLH128sVectorStudy'), dep('SLH128sStressStudy')
from abi import encode
batch = dep('StressBatchStudy', encode(['address'], [stress]))
V = 'verify(bytes32,bytes32,bytes,bytes)'; VV = 'verify(bytes32,bytes,bytes,bytes)'
truth = lambda r: r['ok'] and int.from_bytes(r['ret'], 'big') == 1
nist = json.load(open(R + 'pq-02/fixtures/nist-128s.json'))
exp = {(g['tgId'], t['tcId']): t['testPassed'] for g in nist['expected'] for t in g['tests']}
okc = 0; t0 = time.time()
for g in nist['groups']:
    if g.get('preHash') != 'pure': continue
    for t in g['tests']:
        r = ch.call(vec, call(VV, bytes.fromhex(t['pk']), bytes.fromhex(t['message']), bytes.fromhex(t['signature']), bytes.fromhex(t['context'])))
        okc += truth(r) == exp[(g['tgId'], t['tcId'])]
print('NIST pure vectors on compiled SLH128sVectorStudy: %d/14 (%.0fs)' % (okc, time.time() - t0))
pf = json.load(open(R + 'pq-01/results/public-fixtures.json'))
msg, ctx = bytes.fromhex(pf['message']), bytes.fromhex(pf['context'])
s0 = pf['samples'][0]
for name, addr, want in [('genuine baseline', scratch, 1694192), ('synthetic 525 steps', stress, 2593644)]:
    r = ch.transact(addr, call(V, bytes.fromhex(s0['pk']), msg, bytes.fromhex(s0['sig']), ctx))
    print('%-20s accepted=%s receipt_gas=%d recorded=%d diff=%+d' % (name, truth(r), r['gas_used'], want, r['gas_used'] - want))
r = ch.transact(batch, call('run(bytes32,bytes32,bytes[5],bytes)', bytes.fromhex(s0['pk']), msg, [bytes.fromhex(s0['sig'])] * 5, ctx))
print('five synthetic       receipt_gas=%d recorded=12889344 diff=%+d' % (r['gas_used'], r['gas_used'] - 12889344))
for i, s in enumerate(pf['samples']):
    r = ch.call(scratch, call(V, bytes.fromhex(s['pk']), msg, bytes.fromhex(s['sig']), ctx))
    print('fixture', i, 'scratch accepts', truth(r))
