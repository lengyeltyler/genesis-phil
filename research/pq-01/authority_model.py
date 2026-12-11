"""Bounded executable SPECIFICATION, not contract verification or crypto code."""
from dataclasses import dataclass, replace
from itertools import combinations
import json
from pathlib import Path

@dataclass(frozen=True)
class State:
    keys: tuple = (0, 1, 2)
    epoch: int = 0
    spend_nonce: int = 0
    control_nonce: int = 0
    pending: tuple = ()  # new key set, due time

def quorum(s, signatures):
    # Three distinct enrolled keys; duplicate signatures cannot count twice.
    return len(set(signatures) & set(s.keys)) >= 2

def spend(s, signatures, epoch, nonce):
    if s.pending or epoch != s.epoch or nonce != s.spend_nonce or not quorum(s, signatures):
        return s
    # Accepted failed execution also consumes nonce; asset/fee accounting is out of model.
    return replace(s, spend_nonce=s.spend_nonce+1)

def propose(s, signatures, epoch, nonce, new_keys, pop_keys, now):
    if (epoch != s.epoch or nonce != s.control_nonce or not quorum(s, signatures)
        or len(new_keys)!=3 or len(set(new_keys))!=3 or set(pop_keys)!=set(new_keys)):
        return s
    return replace(s, control_nonce=s.control_nonce+1, pending=(tuple(new_keys), now+2))

def cancel(s, signatures, epoch, nonce):
    if not s.pending or epoch!=s.epoch or nonce!=s.control_nonce or not quorum(s, signatures):
        return s
    return replace(s, control_nonce=s.control_nonce+1, pending=())

def finalize(s, now, expected_keys):
    if not s.pending or now<s.pending[1] or tuple(expected_keys)!=s.pending[0]:
        return s
    return replace(s, keys=s.pending[0],epoch=s.epoch+1,pending=())

def check():
    s=State(); nxt=(3,4,5); cases=0
    for signatures in [(),(0,),(1,),(2,),(0,0),(0,9),(9,10)]:
        assert spend(s,signatures,0,0)==s
        assert propose(s,signatures,0,0,nxt,nxt,0)==s
        cases+=2
    for pair in combinations(s.keys,2):
        assert spend(s,pair,0,0).spend_nonce==1
        p=propose(s,pair,0,0,nxt,nxt,0)
        assert p.pending and p.keys==s.keys
        assert finalize(p,1,nxt)==p
        assert finalize(p,2,(6,7,8))==p
        assert finalize(p,2,nxt).keys==nxt
        assert cancel(p,(0,),0,1)==p
        assert spend(p,pair,0,0)==p
        # Independent control nonce survives normal transfers.
        after_spend=spend(s,pair,0,0)
        assert propose(after_spend,pair,0,0,nxt,nxt,0).pending
        # Key replacement invalidates old-epoch signatures, even if keys overlap later.
        f=finalize(p,2,nxt)
        assert spend(f,(3,4),0,f.spend_nonce)==f
        assert spend(f,pair,f.epoch,f.spend_nonce)==f
        assert propose(s,pair,0,0,nxt,(3,4),0)==s
        assert propose(s,pair,0,0,(3,3,4),(3,4),0)==s
        assert propose(p,pair,0,0,nxt,nxt,1)==p
        p2=propose(p,pair,0,1,nxt,nxt,1)
        assert p2.pending[1]==3 and finalize(p2,2,nxt)==p2
        assert not cancel(p,pair,0,1).pending
        cases+=15
    # Bounded exhaustive exploration with ideal unforgeable, correctly scoped signatures.
    frontier={(State(),0)}; seen=set(frontier); edges=0
    for depth in range(7):
        new=set()
        for state,now in frontier:
            if state.epoch>2 or state.control_nonce>3 or state.spend_nonce>2: continue
            next_keys=(3,4,5) if state.keys==(0,1,2) else (0,1,2)
            q=state.keys[:2]
            outcomes=[(state,min(now+1,4))]
            for actor in [(),(state.keys[0],),(state.keys[0],state.keys[0]),q,(8,9)]:
                for epoch in [state.epoch,max(-1,state.epoch-1)]:
                    for nonce in [state.control_nonce,max(-1,state.control_nonce-1)]:
                        p=propose(state,actor,epoch,nonce,next_keys,next_keys,now)
                        c=cancel(state,actor,epoch,nonce)
                        if not quorum(state,actor): assert p==state and c==state
                        if p!=state: assert p.keys==state.keys and p.pending[1]==now+2
                        outcomes.extend([(p,now),(c,now)])
                a=spend(state,actor,state.epoch,state.spend_nonce)
                if state.pending or not quorum(state,actor): assert a==state
                outcomes.append((a,now))
            f=finalize(state,now,state.pending[0] if state.pending else ())
            if f!=state:
                assert now>=state.pending[1] and f.epoch==state.epoch+1
                assert f.keys==state.pending[0] and not f.pending
            outcomes.append((f,now))
            for outcome in outcomes:
                edges+=1
                assert len(set(outcome[0].keys))==3
                if outcome not in seen: seen.add(outcome);new.add(outcome)
        frontier=new
    result={'status':'passed','targeted_assertion_groups':cases,'depth':7,'unique_states_with_time':len(seen),
      'examined_transitions':edges,'scope':'Abstract bounded model, ideal signatures, no Solidity/crypto/gas/token/fee proof',
      'properties':['distinct quorum','single-key rejection','one-key-loss recovery','freeze blocks spending',
        'permissionless exact finalization after delay','old epoch rejection','independent control nonce',
        'new key possession','replacement restarts delay','quorum-only cancellation']}
    Path('results').mkdir(exist_ok=True);Path('results/authority-model.json').write_text(json.dumps(result,indent=2)+'\n')
    print(json.dumps(result))

if __name__=='__main__': check()
