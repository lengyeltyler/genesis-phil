"""Independent encoding of Phil control signing format v1 (from SIGNING-SCHEMA.md text) and
helpers to drive the compiled ControlStudy on the independent EVM."""
import json
from abi import encode, call, H, K
from keccak import keccak256

Z = bytes(32)
DELAY = 172800
HDR = '(uint256,uint256,uint64,uint64,bytes32)'
ENV_TYPES = ['bytes32', 'uint256', 'address', 'bytes32', 'uint256', 'uint8', 'uint256', 'uint64', 'uint64', 'uint8', 'bytes32']


def profile(verifier, codehash):
    return K(['bytes32', 'bytes32', 'address', 'bytes32'],
             [H('Phil.PQ.VerifierProfile.v1'), H('FIPS205.SLH-DSA-SHA2-128s.pure'), verifier, codehash])


def configuration(prof, keys):
    return K(['bytes32', 'bytes32', 'bytes32[3]'], [H('Phil.PQ.Configuration.v1'), prof, keys])


def envelope(chain, account, prof, keys, h, action, payload):
    vals = [H('Phil.PQ.ControlEnvelope.v1'), chain, account, configuration(prof, keys), h['epoch'], 1, h['nonce'],
            h['validAfter'], h['validUntil'], action, payload]
    enc = encode(ENV_TYPES, vals)
    assert len(enc) == 352
    return keccak256(enc)


def change_digest(chain, account, prof, keys, h, nxt):
    payload = K(['bytes32', 'bytes32', 'bytes32', 'uint64', 'uint256'],
                [H('Phil.PQ.ChangePayload.v1'), configuration(prof, nxt), h['previous'], DELAY, h['epoch'] + 1])
    return envelope(chain, account, prof, keys, h, 1 if h['previous'] == Z else 2, payload)


def cancel_digest(chain, account, prof, keys, h):
    payload = K(['bytes32', 'bytes32'], [H('Phil.PQ.CancelPayload.v1'), h['previous']])
    return envelope(chain, account, prof, keys, h, 3, payload)


def possession(digest, slot):
    return K(['bytes32', 'bytes32', 'uint8'], [H('Phil.PQ.Possession.v1'), digest, slot])


def mock_sig(pk, digest, ctx):
    return K(['bytes32', 'bytes32', 'bytes32'], [pk, digest, keccak256(ctx)])


CTRL, POP = b'Phil.PQ.Control.v1', b'Phil.PQ.Possession.v1'


def htuple(h):
    return [h['epoch'], h['nonce'], h['validAfter'], h['validUntil'], h['previous']]


class Account:
    """Thin driver for a deployed ControlStudy."""

    def __init__(self, ch, build, verifier, keys):
        self.ch, self.verifier = ch, verifier
        self.addr = ch.deploy(bytes.fromhex(build['ControlStudy']['initcode']), encode(['address', 'bytes32[3]'], [verifier, keys]))
        self.prof = profile(verifier, keccak256(ch.accounts[verifier].code)) if ch.accounts.get(verifier) and ch.accounts[verifier].code else None

    def view(self, sig, *args):
        r = self.ch.call(self.addr, call(sig, *args))
        assert r['ok'], r['reason']
        return r['ret']

    def u(self, name):
        return int.from_bytes(self.view(name + '()'), 'big')

    def b(self, name):
        return self.view(name + '()')

    def keys(self):
        return [self.view('keys(uint256)', i) for i in range(3)]

    def state(self):
        return dict(epoch=self.u('epoch'), nonce=self.u('controlNonce'), pending=self.b('pendingId'),
                    readyAt=self.u('readyAt'), frozen=self.u('transfersFrozen'), keys=self.keys())

    def header(self, valid_for=600, previous=None, **kw):
        t = self.ch.timestamp
        h = dict(epoch=self.u('epoch'), nonce=self.u('controlNonce'), validAfter=t - 1, validUntil=t + valid_for,
                 previous=self.b('pendingId') if previous is None else previous)
        h.update(kw)
        return h

    def change_digest(self, h, nxt):
        return change_digest(self.ch.chain_id, self.addr, self.prof, self.keys(), h, nxt)

    def cancel_digest(self, h):
        return cancel_digest(self.ch.chain_id, self.addr, self.prof, self.keys(), h)

    def propose(self, h, nxt, slots, sigs, proofs, commit=True):
        return self.ch.transact(self.addr, call('propose(%s,bytes32[3],uint8[2],bytes[2],bytes[3])' % HDR,
                                                htuple(h), nxt, slots, sigs, proofs), commit=commit)

    def cancel(self, h, slots, sigs, commit=True):
        return self.ch.transact(self.addr, call('cancel(%s,uint8[2],bytes[2])' % HDR, htuple(h), slots, sigs), commit=commit)

    def finalize(self, pid, nxt, commit=True):
        return self.ch.transact(self.addr, call('finalize(bytes32,bytes32[3])', pid, nxt), commit=commit)


class MockSigners:
    """Forgeable keccak 'signatures' accepted by MockV3Verifier (state-machine tests ONLY)."""

    def approve(self, pk, digest):
        return mock_sig(pk, digest, CTRL)

    def prove(self, pk, digest, slot):
        return mock_sig(pk, possession(digest, slot), POP)


def mock_propose(acct, cur_keys, slots, nxt, h=None, commit=True):
    h = h or acct.header()
    d = acct.change_digest(h, nxt)
    m = MockSigners()
    r = acct.propose(h, nxt, slots, [m.approve(cur_keys[s], d) for s in slots],
                     [m.prove(nxt[i], d, i) for i in range(3)], commit=commit)
    return r, d, h


def mock_cancel(acct, cur_keys, slots, h=None, commit=True):
    h = h or acct.header()
    d = acct.cancel_digest(h)
    m = MockSigners()
    return acct.cancel(h, slots, [m.approve(cur_keys[s], d) for s in slots], commit=commit), d
