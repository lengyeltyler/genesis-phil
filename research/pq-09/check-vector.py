from pathlib import Path
import json,sys
root=Path(__file__).resolve().parent
sys.path.insert(0,str(root.parent/'pq-review-claude/tools'))
from abi import H,K,encode
from keccak import keccak256
v=json.loads((root/'results/revocation-vector.json').read_text());e,s=v['environment'],v['request'];B=lambda x:bytes.fromhex(x.removeprefix('0x'))
config=K(['bytes32','bytes32','bytes32[3]'],[H('Phil.PQ.Configuration.v1'),B(e['profile']),list(map(B,e['keys']))])
payload=K(['bytes32','uint256'],[H('Phil.PQ.SpendRevokePayload.v1'),int(s['nonce'])+1])
types=['bytes32','uint256','address','bytes32','uint256','uint8','uint256','uint64','uint64','uint8','bytes32']
values=[H('Phil.PQ.SpendRevokeEnvelope.v1'),int(e['chain']),int(e['account'],16),config,int(s['epoch']),2,int(s['nonce']),int(s['validAfter']),int(s['validUntil']),2,payload]
b=encode(types,values);assert len(b)==352;assert b==B(v['encoded']);assert keccak256(b)==B(v['digest'])
result={'independent_python_encoding':'matched','envelope_bytes':len(b)};(root/'results/encoding-crosscheck.json').write_text(json.dumps(result,indent=2)+'\n');print(json.dumps(result))
