"""Clean-room FIPS 205 SLH-DSA-SHA2-128s (pure mode), written from the standard's algorithms.

Independent of the Solidity verifier and of noble. Uses the full 32-byte uncompressed ADRS
internally and compresses per FIPS 205 section 11.2 (ADRSc = layer(1)||tree(8)||type(1)||words 5-7).
Research/test use only: not constant-time, not side-channel hardened.
"""
import hashlib
import hmac
import os

n, h, d, hp, a, k, lgw, m = 16, 63, 7, 9, 12, 14, 4, 30
w = 1 << lgw
len1 = 8 * n // lgw                                    # 32
len2 = 3                                               # floor(log2(len1*(w-1))/lgw)+1
LEN = len1 + len2                                      # 35
SIG_BYTES = n + k * (1 + a) * n + (h + d * LEN) * n    # 7856
WOTS_HASH, WOTS_PK, TREE, FORS_TREE, FORS_ROOTS, WOTS_PRF, FORS_PRF = 0, 1, 2, 3, 4, 5, 6

STATS = {'F': 0, 'H': 0, 'T': 0}


class ADRS:
    __slots__ = ('layer', 'tree', 'type', 'w1', 'w2', 'w3')

    def __init__(self):
        self.layer = self.tree = self.type = self.w1 = self.w2 = self.w3 = 0

    def copy(self):
        x = ADRS()
        x.layer, x.tree, x.type, x.w1, x.w2, x.w3 = self.layer, self.tree, self.type, self.w1, self.w2, self.w3
        return x

    def set_type(self, t):      # setTypeAndClear
        self.type, self.w1, self.w2, self.w3 = t, 0, 0, 0

    def c(self):
        return (self.layer.to_bytes(1, 'big') + self.tree.to_bytes(8, 'big') + self.type.to_bytes(1, 'big')
                + self.w1.to_bytes(4, 'big') + self.w2.to_bytes(4, 'big') + self.w3.to_bytes(4, 'big'))


def _sha(x):
    return hashlib.sha256(x).digest()


def F(seed, adrs, m1):
    STATS['F'] += 1
    return _sha(seed + bytes(64 - n) + adrs.c() + m1)[:n]


def Hh(seed, adrs, m2):
    STATS['H'] += 1
    return _sha(seed + bytes(64 - n) + adrs.c() + m2)[:n]


def T(seed, adrs, ml):
    STATS['T'] += 1
    return _sha(seed + bytes(64 - n) + adrs.c() + ml)[:n]


def PRF(seed, sk_seed, adrs):
    return _sha(seed + bytes(64 - n) + adrs.c() + sk_seed)[:n]


def PRF_msg(sk_prf, opt, msg):
    return hmac.new(sk_prf, opt + msg, hashlib.sha256).digest()[:n]


def mgf1(seed, length):
    out, c = b'', 0
    while len(out) < length:
        out += _sha(seed + c.to_bytes(4, 'big'))
        c += 1
    return out[:length]


def H_msg(R, seed, root, M):
    return mgf1(R + seed + _sha(R + seed + root + M), m)


def base_2b(X, b, out_len):
    i, bits, total, out = 0, 0, 0, []
    for _ in range(out_len):
        while bits < b:
            total = (total << 8) | X[i]
            i += 1
            bits += 8
        bits -= b
        out.append((total >> bits) & ((1 << b) - 1))
    return out


def chain(X, i, s, seed, adrs):
    tmp = X
    for j in range(i, i + s):
        adrs.w3 = j
        tmp = F(seed, adrs, tmp)
    return tmp


def wots_digits(M):
    msg = base_2b(M, lgw, len1)
    csum = sum(w - 1 - x for x in msg)
    csum <<= (8 - ((len2 * lgw) % 8)) % 8
    return msg + base_2b(csum.to_bytes((len2 * lgw + 7) // 8, 'big'), lgw, len2)


def wots_pkgen(sk_seed, seed, adrs):
    sk_adrs = adrs.copy(); sk_adrs.set_type(WOTS_PRF); sk_adrs.w1 = adrs.w1
    tmp = b''
    for i in range(LEN):
        sk_adrs.w2 = i
        sk = PRF(seed, sk_seed, sk_adrs)
        adrs.w2 = i
        tmp += chain(sk, 0, w - 1, seed, adrs)
    pk_adrs = adrs.copy(); pk_adrs.set_type(WOTS_PK); pk_adrs.w1 = adrs.w1
    return T(seed, pk_adrs, tmp)


def wots_sign(M, sk_seed, seed, adrs):
    msg = wots_digits(M)
    sk_adrs = adrs.copy(); sk_adrs.set_type(WOTS_PRF); sk_adrs.w1 = adrs.w1
    sig = b''
    for i in range(LEN):
        sk_adrs.w2 = i
        sk = PRF(seed, sk_seed, sk_adrs)
        adrs.w2 = i
        sig += chain(sk, 0, msg[i], seed, adrs)
    return sig


def wots_pk_from_sig(sig, M, seed, adrs):
    msg = wots_digits(M)
    tmp = b''
    for i in range(LEN):
        adrs.w2 = i
        tmp += chain(sig[i * n:(i + 1) * n], msg[i], w - 1 - msg[i], seed, adrs)
    pk_adrs = adrs.copy(); pk_adrs.set_type(WOTS_PK); pk_adrs.w1 = adrs.w1
    return T(seed, pk_adrs, tmp)


def xmss_node(sk_seed, i, z, seed, adrs):
    if z == 0:
        adrs.set_type(WOTS_HASH); adrs.w1 = i
        return wots_pkgen(sk_seed, seed, adrs)
    lnode = xmss_node(sk_seed, 2 * i, z - 1, seed, adrs)
    rnode = xmss_node(sk_seed, 2 * i + 1, z - 1, seed, adrs)
    adrs.set_type(TREE); adrs.w2 = z; adrs.w3 = i
    return Hh(seed, adrs, lnode + rnode)


def xmss_sign(M, sk_seed, idx, seed, adrs):
    # Build whole tree once (iterative) to get the auth path cheaply.
    leaves = []
    for i in range(1 << hp):
        ad = adrs.copy(); ad.set_type(WOTS_HASH); ad.w1 = i
        leaves.append(wots_pkgen(sk_seed, seed, ad))
    levels = [leaves]
    for z in range(1, hp + 1):
        prev, cur = levels[-1], []
        for i in range(len(prev) // 2):
            ad = adrs.copy(); ad.set_type(TREE); ad.w2 = z; ad.w3 = i
            cur.append(Hh(seed, ad, prev[2 * i] + prev[2 * i + 1]))
        levels.append(cur)
    auth = b''.join(levels[j][(idx >> j) ^ 1] for j in range(hp))
    ad = adrs.copy(); ad.set_type(WOTS_HASH); ad.w1 = idx
    sig = wots_sign(M, sk_seed, seed, ad)
    return sig + auth, levels[hp][0]


def xmss_pk_from_sig(idx, sig_xmss, M, seed, adrs):
    adrs.set_type(WOTS_HASH); adrs.w1 = idx
    node = wots_pk_from_sig(sig_xmss[:LEN * n], M, seed, adrs)
    auth = sig_xmss[LEN * n:]
    adrs.set_type(TREE); adrs.w3 = idx
    for kk in range(hp):
        adrs.w2 = kk + 1
        a_k = auth[kk * n:(kk + 1) * n]
        if (idx >> kk) & 1 == 0:
            adrs.w3 = adrs.w3 // 2
            node = Hh(seed, adrs, node + a_k)
        else:
            adrs.w3 = (adrs.w3 - 1) // 2
            node = Hh(seed, adrs, a_k + node)
    return node


def ht_sign(M, sk_seed, seed, idx_tree, idx_leaf):
    adrs = ADRS(); adrs.tree = idx_tree
    sig_tmp, root = xmss_sign(M, sk_seed, idx_leaf, seed, adrs)
    sig = sig_tmp
    for j in range(1, d):
        idx_leaf = idx_tree % (1 << hp)
        idx_tree >>= hp
        adrs = ADRS(); adrs.layer = j; adrs.tree = idx_tree
        sig_tmp, root = xmss_sign(root, sk_seed, idx_leaf, seed, adrs)
        sig += sig_tmp
    return sig


def ht_verify(M, sig_ht, seed, idx_tree, idx_leaf, pk_root):
    adrs = ADRS(); adrs.tree = idx_tree
    step = (hp + LEN) * n
    node = xmss_pk_from_sig(idx_leaf, sig_ht[:step], M, seed, adrs)
    for j in range(1, d):
        idx_leaf = idx_tree % (1 << hp)
        idx_tree >>= hp
        adrs = ADRS(); adrs.layer = j; adrs.tree = idx_tree
        node = xmss_pk_from_sig(idx_leaf, sig_ht[j * step:(j + 1) * step], node, seed, adrs)
    return node == pk_root


def fors_skgen(sk_seed, seed, adrs, idx):
    sk_adrs = adrs.copy(); sk_adrs.set_type(FORS_PRF); sk_adrs.w1 = adrs.w1; sk_adrs.w3 = idx
    return PRF(seed, sk_seed, sk_adrs)


def fors_tree(sk_seed, t, seed, adrs):
    leaves = []
    for j in range(1 << a):
        gi = t * (1 << a) + j
        sk = fors_skgen(sk_seed, seed, adrs, gi)
        ad = adrs.copy(); ad.w2 = 0; ad.w3 = gi
        leaves.append(F(seed, ad, sk))
    levels = [leaves]
    for z in range(1, a + 1):
        prev, cur = levels[-1], []
        for i in range(len(prev) // 2):
            ad = adrs.copy(); ad.w2 = z; ad.w3 = t * (1 << (a - z)) + i
            cur.append(Hh(seed, ad, prev[2 * i] + prev[2 * i + 1]))
        levels.append(cur)
    return levels


def fors_sign(md, sk_seed, seed, adrs):
    idx = base_2b(md, a, k)
    sig = b''
    for t in range(k):
        sig += fors_skgen(sk_seed, seed, adrs, t * (1 << a) + idx[t])
        levels = fors_tree(sk_seed, t, seed, adrs)
        sig += b''.join(levels[j][(idx[t] >> j) ^ 1] for j in range(a))
    return sig


def fors_pk_from_sig(sig_fors, md, seed, adrs):
    idx = base_2b(md, a, k)
    roots = b''
    for i in range(k):
        off = i * (a + 1) * n
        sk = sig_fors[off:off + n]
        auth = sig_fors[off + n:off + (a + 1) * n]
        adrs.w2 = 0; adrs.w3 = i * (1 << a) + idx[i]
        node = F(seed, adrs, sk)
        for j in range(a):
            adrs.w2 = j + 1
            if (idx[i] >> j) & 1 == 0:
                adrs.w3 = adrs.w3 // 2
                node = Hh(seed, adrs, node + auth[j * n:(j + 1) * n])
            else:
                adrs.w3 = (adrs.w3 - 1) // 2
                node = Hh(seed, adrs, auth[j * n:(j + 1) * n] + node)
        roots += node
    pk_adrs = adrs.copy(); pk_adrs.set_type(FORS_ROOTS); pk_adrs.w1 = adrs.w1
    return T(seed, pk_adrs, roots)


def _split_digest(digest):
    md = digest[:(k * a + 7) // 8]
    t_tree = digest[21:21 + (h - h // d + 7) // 8]
    t_leaf = digest[28:28 + (h // d + 7) // 8]
    idx_tree = int.from_bytes(t_tree, 'big') % (1 << (h - h // d))
    idx_leaf = int.from_bytes(t_leaf, 'big') % (1 << (h // d))
    return md, idx_tree, idx_leaf


def keygen(seed=None):
    """Returns (sk, pk). sk = SK.seed||SK.prf||PK.seed||PK.root."""
    seed = seed or os.urandom(3 * n)
    sk_seed, sk_prf, pk_seed = seed[:n], seed[n:2 * n], seed[2 * n:]
    adrs = ADRS(); adrs.layer = d - 1
    # top-layer root via iterative tree build
    _, root = xmss_sign(bytes(n), sk_seed, 0, pk_seed, adrs)
    return sk_seed + sk_prf + pk_seed + root, pk_seed + root


def sign_internal(M, sk, addrnd=None):
    sk_seed, sk_prf, pk_seed, pk_root = sk[:n], sk[n:2 * n], sk[2 * n:3 * n], sk[3 * n:]
    opt = addrnd if addrnd is not None else pk_seed
    R = PRF_msg(sk_prf, opt, M)
    md, idx_tree, idx_leaf = _split_digest(H_msg(R, pk_seed, pk_root, M))
    adrs = ADRS(); adrs.tree = idx_tree; adrs.set_type(FORS_TREE); adrs.w1 = idx_leaf
    sig_fors = fors_sign(md, sk_seed, pk_seed, adrs)
    pk_fors = fors_pk_from_sig(sig_fors, md, pk_seed, adrs.copy())
    return R + sig_fors + ht_sign(pk_fors, sk_seed, pk_seed, idx_tree, idx_leaf)


def verify_internal(M, sig, pk):
    if len(sig) != SIG_BYTES or len(pk) != 2 * n:
        return False
    pk_seed, pk_root = pk[:n], pk[n:]
    R = sig[:n]
    sig_fors = sig[n:n + k * (a + 1) * n]
    sig_ht = sig[n + k * (a + 1) * n:]
    md, idx_tree, idx_leaf = _split_digest(H_msg(R, pk_seed, pk_root, M))
    adrs = ADRS(); adrs.tree = idx_tree; adrs.set_type(FORS_TREE); adrs.w1 = idx_leaf
    pk_fors = fors_pk_from_sig(sig_fors, md, pk_seed, adrs)
    return ht_verify(pk_fors, sig_ht, pk_seed, idx_tree, idx_leaf, pk_root)


def _mprime(M, ctx):
    if len(ctx) > 255:
        raise ValueError('context too long')
    return b'\x00' + bytes([len(ctx)]) + ctx + M


def sign(M, sk, ctx=b'', randomize=True):
    return sign_internal(_mprime(M, ctx), sk, os.urandom(n) if randomize else None)


def verify(M, sig, pk, ctx=b''):
    if len(ctx) > 255:
        return False
    return verify_internal(_mprime(M, ctx), sig, pk)


def wots_steps(M_pure, sig, pk):
    """Total WOTS chain F-steps a verifier performs for this (message, signature)."""
    pk_seed, pk_root = pk[:n], pk[n:]
    R = sig[:n]
    md, idx_tree, idx_leaf = _split_digest(H_msg(R, pk_seed, pk_root, M_pure))
    adrs = ADRS(); adrs.tree = idx_tree; adrs.set_type(FORS_TREE); adrs.w1 = idx_leaf
    node = fors_pk_from_sig(sig[n:n + k * (a + 1) * n], md, pk_seed, adrs)
    step = (hp + LEN) * n
    sig_ht = sig[n + k * (a + 1) * n:]
    total, it, il = 0, idx_tree, idx_leaf
    for j in range(d):
        if j:
            il = it % (1 << hp); it >>= hp
        total += sum(w - 1 - x for x in wots_digits(node))
        ad = ADRS(); ad.layer = j; ad.tree = it
        node = xmss_pk_from_sig(il, sig_ht[j * step:(j + 1) * step], node, pk_seed, ad)
    return total
