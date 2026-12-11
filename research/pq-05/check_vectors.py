"""Cross-check v2 vectors with Claude's independent Python ABI/Keccak implementation.
The v2 schema adapter below is new Codex code, not new feedback from Claude.
"""
from pathlib import Path
import sys,json
root=Path(__file__).resolve().parent
sys.path.insert(0,str(root.parent/'pq-review-claude/tools'))
from abi import encode,H,K
from keccak import keccak256
vectors=json.loads((root/'results/signing-vectors-v2.json').read_text())
B=lambda x:bytes.fromhex(x.removeprefix('0x'))
def configuration(profile,keys):
 return K(['bytes32','bytes32','bytes32[3]'],[H('Phil.PQ.Configuration.v1'),B(profile),list(map(B,keys))])
for v in vectors:
 e,h=v['environment'],v['header'];previous=B(h['previous']);nonce=int(h['nonce']);epoch=int(h['epoch'])
 if v['name'] in ('propose','replace'):
  action=1 if previous==bytes(32) else 2
  payload=K(['bytes32','bytes32','bytes32','uint64','uint256'],[H('Phil.PQ.ChangePayload.v1'),configuration(e['profile'],v['next']),previous,172800,epoch+1])
 elif v['name']=='cancel':
  action=3;payload=K(['bytes32','bytes32'],[H('Phil.PQ.CancelPayload.v1'),previous])
 elif v['name']=='invalidate':
  action=4;payload=K(['bytes32','bytes32','uint256'],[H('Phil.PQ.InvalidatePayload.v2'),previous,nonce+1])
 else:raise AssertionError(v['name'])
 types=['bytes32','uint256','address','bytes32','uint256','uint8','uint256','uint64','uint64','uint8','bytes32']
 values=[H('Phil.PQ.ControlEnvelope.v2'),int(e['chain']),int(e['account'],16),configuration(e['profile'],e['keys']),epoch,1,nonce,int(h['validAfter']),int(h['validUntil']),action,payload]
 encoded=encode(types,values);assert len(encoded)==352
 assert encoded==B(v['encoded']) and keccak256(encoded)==B(v['digest']),v['name']
result={'independent_python_abi_keccak_matches':len(vectors),'actions':[v['name'] for v in vectors],'scope':'valid public vector encodings, not adversarial ABI parser validation'}
(root/'results/encoding-crosscheck.json').write_text(json.dumps(result,indent=2)+'\n');print(json.dumps(result))
