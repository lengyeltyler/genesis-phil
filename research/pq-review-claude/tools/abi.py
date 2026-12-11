"""Small Solidity ABI encoder (static ints/bytesN/address, bytes, string, T[k], T[], tuples)."""
import re
from keccak import keccak256


def _is_dynamic(t):
    if t in ('bytes', 'string') or t.endswith('[]'):
        return True
    if t.startswith('('):
        return any(_is_dynamic(x) for x in split_tuple(t))
    m = re.match(r'^(.*)\[(\d+)\]$', t)
    if m:
        return _is_dynamic(m.group(1))
    return False


def split_tuple(t):
    inner, depth, cur, out = t[1:-1], 0, '', []
    for ch in inner:
        if ch == ',' and depth == 0:
            out.append(cur); cur = ''
            continue
        depth += ch == '('
        depth -= ch == ')'
        cur += ch
    if cur:
        out.append(cur)
    return out


def _word(v):
    return (v % (1 << 256)).to_bytes(32, 'big')


def enc(t, v):
    if t.startswith('(') and t.endswith(')'):
        return encode(split_tuple(t), v)
    m = re.match(r'^(.*)\[(\d*)\]$', t)
    if m:
        base, k = m.group(1), m.group(2)
        body = encode([base] * len(v), v)
        return body if k else _word(len(v)) + body
    if t in ('bytes', 'string'):
        b = v.encode() if isinstance(v, str) and t == 'string' else v
        return _word(len(b)) + b + b'\x00' * ((-len(b)) % 32)
    if t.startswith('bytes'):
        b = v if isinstance(v, (bytes, bytearray)) else bytes.fromhex(v[2:] if v.startswith('0x') else v)
        return bytes(b).ljust(32, b'\x00')
    if t == 'address' or t.startswith('uint') or t == 'bool':
        return _word(int(v))
    if t.startswith('int'):
        return _word(int(v))
    raise ValueError(t)


def encode(types, values):
    heads, tails = [], []
    head_len = sum(32 if _is_dynamic(t) else len(enc(t, v)) for t, v in zip(types, values))
    for t, v in zip(types, values):
        e = enc(t, v)
        if _is_dynamic(t):
            heads.append(_word(head_len + sum(len(x) for x in tails)))
            tails.append(e)
        else:
            heads.append(e)
    return b''.join(heads) + b''.join(tails)


def selector(sig):
    return keccak256(sig.encode())[:4]


def call(sig, *values):
    types = split_tuple(sig[sig.index('('):])
    return selector(sig) + encode(types, list(values))


def H(label):
    return keccak256(label.encode())


def K(types, values):
    return keccak256(encode(types, values))
