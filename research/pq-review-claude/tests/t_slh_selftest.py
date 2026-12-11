import os, sys, json, time
sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'tools'))
import slh
R=os.environ.get('PHIL_RESEARCH', os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))).rstrip('/')+'/'
nist=json.load(open(R+'pq-02/fixtures/nist-128s.json'))
exp={(g['tgId'],t['tcId']):t['testPassed'] for g in nist['expected'] for t in g['tests']}
ok=0; tot=0
for g in nist['groups']:
    if g.get('preHash')!='pure' or g['parameterSet']!='SLH-DSA-SHA2-128s': continue
    for t in g['tests']:
        got=slh.verify(bytes.fromhex(t['message']),bytes.fromhex(t['signature']),bytes.fromhex(t['pk']),bytes.fromhex(t['context']))
        e=exp[(g['tgId'],t['tcId'])]; tot+=1; ok+=got==e
        print(t['tcId'],'expected',e,'got',got)
print('NIST pure 128s:',ok,'/',tot)
pf=json.load(open(R+'pq-01/results/public-fixtures.json'))
for s in pf['samples']:
    print('pq-01 fixture', {k:v for k,v in s.items() if k not in('pk','sig')}, slh.verify(bytes.fromhex(pf['message']),bytes.fromhex(s['sig']),bytes.fromhex(s['pk']),bytes.fromhex(pf['context'])))
t0=time.time(); sk,pk=slh.keygen(); t1=time.time()
sig=slh.sign(b'x'*32,sk,b'Phil.PQ.Control.v1'); t2=time.time()
print('own keygen %.1fs sign %.1fs verify'%(t1-t0,t2-t1), slh.verify(b'x'*32,sig,pk,b'Phil.PQ.Control.v1'), 'wrong ctx', slh.verify(b'x'*32,sig,pk,b'Phil.PQ.Possession.v1'))
okI=totI=0
for g in nist['groups']:
    if g.get('signatureInterface')!='internal': continue
    for t in g['tests']:
        got=slh.verify_internal(bytes.fromhex(t['message']),bytes.fromhex(t['signature']),bytes.fromhex(t['pk']))
        totI+=1; okI+=got==exp[(g['tgId'],t['tcId'])]
print('NIST internal-interface 128s (clean-room only):',okI,'/',totI)
