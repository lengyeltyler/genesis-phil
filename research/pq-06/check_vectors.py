"""Transfer vector cross-check using Claude's separate Python ABI/Keccak implementation."""
from pathlib import Path
import sys,json
root=Path(__file__).resolve().parent
sys.path.insert(0,str(root.parent/'pq-review-claude/tools'))
from abi import encode,H,K
from keccak import keccak256
B=lambda h:bytes.fromhex(h.removeprefix('0x'))
A=lambda h:int(h,16)
checks=[]
for kind in ['eth','erc20']:
 v=json.loads((root/f'results/transfer-vector-{kind}.json').read_text());e,s=v['environment'],v['request']
 configuration=K(['bytes32','bytes32','bytes32[3]'],[H('Phil.PQ.Configuration.v1'),B(e['profile']),list(map(B,e['keys']))])
 payload=K(['bytes32','address','bytes32','address','uint256','address','uint256','uint32','uint32'],[H('Phil.PQ.TransferPayload.v1'),A(s['asset']),bytes(32) if A(s['asset'])==0 else B(e['tokenCodehash']),A(s['recipient']),int(s['amount']),A(s['feeRecipient']),int(s['fee']),int(s['assetGas']),int(s['feeGas'])])
 types=['bytes32','uint256','address','bytes32','uint256','uint8','uint256','uint64','uint64','uint8','bytes32']
 values=[H('Phil.PQ.TransferEnvelope.v1'),int(e['chain']),A(e['account']),configuration,int(s['epoch']),2,int(s['nonce']),int(s['validAfter']),int(s['validUntil']),1,payload]
 encoded=encode(types,values);assert len(encoded)==352;assert encoded==B(v['encoded']);assert keccak256(encoded)==B(v['digest']);checks.append(kind)
result={'independent_python_matches':checks};(root/'results/encoding-crosscheck.json').write_text(json.dumps(result,indent=2)+'\n');print(json.dumps(result))
