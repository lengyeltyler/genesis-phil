"""Minimal independent EVM (Osaka rules for the opcodes solc 0.8.28 emits for these contracts).

Scope: enough to deploy and execute the PQ study contracts and measure receipt gas.
Implements EIP-2929/2930 warm/cold access, EIP-2200/3529 SSTORE pricing and refund cap,
EIP-3860 initcode, EIP-5656 MCOPY, EIP-1153 transient storage, EIP-7623 calldata floor,
EIP-7825 transaction gas cap, the SHA-256 (0x02) and identity (0x04) precompiles.
NOT a conformance-tested client. Any opcode it does not implement raises loudly.
"""
import hashlib
from keccak import keccak256

U = 1 << 256
MASK = U - 1
TX_GAS_CAP = 1 << 24


class EVMError(Exception):
    pass


class Revert(Exception):
    def __init__(self, data):
        self.data = data


class OOG(Exception):
    pass


def s(x):
    return x - U if x >> 255 else x


def reason(data):
    """Decode Error(string) revert data."""
    if data[:4] == bytes.fromhex('08c379a0'):
        ln = int.from_bytes(data[36:68], 'big')
        return data[68:68 + ln].decode()
    return '0x' + data.hex()


class Account:
    def __init__(self, code=b''):
        self.code = code
        self.storage = {}
        self.nonce = 1 if code else 0


class Chain:
    def __init__(self, chain_id=31337, timestamp=1_800_000_000):
        self.accounts = {}
        self.chain_id = chain_id
        self.timestamp = timestamp
        self.number = 1
        self.sender = 0xf39fd6e51aad88f6f4ce6ab8827279cfffb92266
        self.accounts[self.sender] = Account()
        self.trace_hook = None

    # ------------------------------------------------------------------ tx level
    def _intrinsic(self, data, create):
        z = data.count(0)
        nz = len(data) - z
        g = 21000 + 4 * z + 16 * nz
        if create:
            g += 32000 + 2 * ((len(data) + 31) // 32)
        floor = 21000 + 10 * (z + 4 * nz)
        return g, floor

    def _new_tx(self, to):
        self.warm_addr = {self.sender, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 0x100}
        if to is not None:
            self.warm_addr.add(to)
        self.warm_slot = set()
        self.original = {}
        self.refund = 0
        self.transient = {}

    def snapshot(self):
        return {a: (acc.code, dict(acc.storage), acc.nonce) for a, acc in self.accounts.items()}

    def restore(self, snap):
        self.accounts = {}
        for a, (code, st, n) in snap.items():
            acc = Account(code)
            acc.storage = st
            acc.nonce = n
            self.accounts[a] = acc

    def deploy(self, initcode, args=b''):
        data = initcode + args
        intr, floor = self._intrinsic(data, True)
        n = self.accounts[self.sender].nonce
        self.accounts[self.sender].nonce += 1
        addr = int.from_bytes(keccak256(_rlp_addr_nonce(self.sender, n))[12:], 'big')
        self._new_tx(addr)
        snap = self.snapshot()
        self.accounts[addr] = Account()
        gas = TX_GAS_CAP - intr
        try:
            ok, out, left = self._run(addr, self.sender, data, gas, b'', static=False, code=data)
        except Exception:
            self.restore(snap)
            raise
        if not ok:
            self.restore(snap)
            raise EVMError('deploy reverted: ' + reason(out))
        left -= 200 * len(out)
        if left < 0:
            raise EVMError('deploy out of gas for code deposit')
        self.accounts[addr].code = out
        self.accounts[addr].nonce = 1
        return addr

    def transact(self, to, data, gas_limit=TX_GAS_CAP, commit=True):
        """Returns dict(ok, ret, gas_used, reason). Reverted txs consume gas but roll back state."""
        if gas_limit > TX_GAS_CAP:
            raise EVMError('EIP-7825: gas limit above transaction cap')
        intr, floor = self._intrinsic(data, False)
        if gas_limit < max(intr, floor):
            raise EVMError('intrinsic gas too low')
        self._new_tx(to)
        snap = self.snapshot()
        ok, out, left = self._run(to, self.sender, data, gas_limit - intr, b'', static=False)
        used = gas_limit - left
        if ok:
            used -= min(self.refund, used // 5)
        used = max(used, floor)
        if not ok or not commit:
            self.restore(snap)
        return {'ok': ok, 'ret': out, 'gas_used': used, 'reason': None if ok else reason(out)}

    def call(self, to, data):
        r = self.transact(to, data, commit=False)
        return r

    # ------------------------------------------------------------------ frames
    def _access(self, addr):
        if addr in self.warm_addr:
            return 100
        self.warm_addr.add(addr)
        return 2600

    def _run(self, addr, caller, calldata, gas, value, static, code=None, depth=0):
        if depth > 1024:
            return False, b'', gas
        if code is None:
            if addr in (2, 4):
                return self._precompile(addr, calldata, gas)
            acc = self.accounts.get(addr)
            code = acc.code if acc else b''
        if not code:
            return True, b'', gas
        f = Frame(self, addr, caller, calldata, gas, code, static, depth)
        snap = self.snapshot()
        saved = (set(self.warm_addr), set(self.warm_slot), self.refund, dict(self.transient))
        try:
            out = f.execute()
            return True, out, f.gas
        except Revert as r:
            self.restore(snap)
            self.warm_addr, self.warm_slot, self.refund, self.transient = saved
            return False, r.data, f.gas
        except (OOG, EVMError) as e:
            self.restore(snap)
            self.warm_addr, self.warm_slot, self.refund, self.transient = saved
            if isinstance(e, EVMError) and 'unimplemented' in str(e):
                raise
            return False, b'', 0

    def _precompile(self, addr, data, gas):
        words = (len(data) + 31) // 32
        if addr == 2:
            cost = 60 + 12 * words
            if gas < cost:
                return False, b'', 0
            return True, hashlib.sha256(data).digest(), gas - cost
        cost = 15 + 3 * words
        if gas < cost:
            return False, b'', 0
        return True, bytes(data), gas - cost


def _rlp_addr_nonce(sender, nonce):
    a = b'\x94' + sender.to_bytes(20, 'big')
    if nonce == 0:
        n = b'\x80'
    elif nonce < 0x80:
        n = bytes([nonce])
    else:
        nb = nonce.to_bytes((nonce.bit_length() + 7) // 8, 'big')
        n = bytes([0x80 + len(nb)]) + nb
    body = a + n
    return bytes([0xc0 + len(body)]) + body


class Frame:
    def __init__(self, chain, addr, caller, calldata, gas, code, static, depth):
        self.c, self.addr, self.caller, self.data = chain, addr, caller, calldata
        self.gas, self.code, self.static, self.depth = gas, code, static, depth
        self.stack, self.mem, self.ret = [], bytearray(), b''
        self.jumpdests = set()
        i = 0
        while i < len(code):
            op = code[i]
            if op == 0x5b:
                self.jumpdests.add(i)
            i += 1 + (op - 0x5f if 0x60 <= op <= 0x7f else 0)

    def use(self, g):
        self.gas -= g
        if self.gas < 0:
            raise OOG()

    def mexp(self, off, size):
        if size == 0:
            return
        end = off + size
        if end > 1 << 32:
            raise OOG()
        new_w = (end + 31) // 32
        old_w = len(self.mem) // 32
        if new_w > old_w:
            self.use((3 * new_w + new_w * new_w // 512) - (3 * old_w + old_w * old_w // 512))
            self.mem.extend(b'\x00' * (32 * (new_w - old_w)))

    def pop(self):
        return self.stack.pop()

    def push(self, v):
        if len(self.stack) >= 1024:
            raise EVMError('stack overflow')
        self.stack.append(v & MASK)

    def mread(self, off, size):
        if size == 0:
            return b''
        self.mexp(off, size)
        return bytes(self.mem[off:off + size])

    def execute(self):
        code, c = self.code, self.c
        pc = 0
        n = len(code)
        while pc < n:
            op = code[pc]
            pc += 1
            if 0x60 <= op <= 0x7f:
                k = op - 0x5f
                self.use(3)
                self.push(int.from_bytes(code[pc:pc + k].ljust(k, b'\x00'), 'big'))
                pc += k
                continue
            if 0x80 <= op <= 0x8f:
                self.use(3)
                self.push(self.stack[-(op - 0x7f)])
                continue
            if 0x90 <= op <= 0x9f:
                self.use(3)
                i = -(op - 0x8e)
                self.stack[-1], self.stack[i] = self.stack[i], self.stack[-1]
                continue
            P = self.pop
            if op == 0x00:
                return b''
            elif op == 0x01: self.use(3); self.push(P() + P())
            elif op == 0x02: self.use(5); self.push(P() * P())
            elif op == 0x03: self.use(3); a = P(); b = P(); self.push(a - b)
            elif op == 0x04:
                self.use(5); a = P(); b = P(); self.push(a // b if b else 0)
            elif op == 0x05:
                self.use(5); a = s(P()); b = s(P())
                self.push(0 if b == 0 else (abs(a) // abs(b)) * (1 if (a < 0) == (b < 0) else -1))
            elif op == 0x06:
                self.use(5); a = P(); b = P(); self.push(a % b if b else 0)
            elif op == 0x07:
                self.use(5); a = s(P()); b = s(P())
                self.push(0 if b == 0 else (abs(a) % abs(b)) * (-1 if a < 0 else 1))
            elif op == 0x08:
                self.use(8); a = P(); b = P(); m = P(); self.push((a + b) % m if m else 0)
            elif op == 0x09:
                self.use(8); a = P(); b = P(); m = P(); self.push((a * b) % m if m else 0)
            elif op == 0x0a:
                a = P(); e = P(); self.use(10 + 50 * ((e.bit_length() + 7) // 8)); self.push(pow(a, e, U))
            elif op == 0x0b:
                self.use(5); b = P(); x = P()
                if b < 31:
                    bit = b * 8 + 7
                    x = x | (MASK << bit) if (x >> bit) & 1 else x & ((1 << bit) - 1)
                self.push(x)
            elif op == 0x10: self.use(3); a = P(); b = P(); self.push(int(a < b))
            elif op == 0x11: self.use(3); a = P(); b = P(); self.push(int(a > b))
            elif op == 0x12: self.use(3); a = P(); b = P(); self.push(int(s(a) < s(b)))
            elif op == 0x13: self.use(3); a = P(); b = P(); self.push(int(s(a) > s(b)))
            elif op == 0x14: self.use(3); self.push(int(P() == P()))
            elif op == 0x15: self.use(3); self.push(int(P() == 0))
            elif op == 0x16: self.use(3); self.push(P() & P())
            elif op == 0x17: self.use(3); self.push(P() | P())
            elif op == 0x18: self.use(3); self.push(P() ^ P())
            elif op == 0x19: self.use(3); self.push(MASK ^ P())
            elif op == 0x1a:
                self.use(3); i = P(); x = P(); self.push((x >> (248 - 8 * i)) & 0xff if i < 32 else 0)
            elif op == 0x1b: self.use(3); sh = P(); x = P(); self.push(x << sh if sh < 256 else 0)
            elif op == 0x1c: self.use(3); sh = P(); x = P(); self.push(x >> sh if sh < 256 else 0)
            elif op == 0x1d:
                self.use(3); sh = P(); x = s(P()); self.push(x >> sh if sh < 256 else (0 if x >= 0 else MASK))
            elif op == 0x20:
                off = P(); size = P(); w = (size + 31) // 32
                self.use(30 + 6 * w); d = self.mread(off, size)
                self.push(int.from_bytes(keccak256(d), 'big'))
            elif op == 0x30: self.use(2); self.push(self.addr)
            elif op == 0x32 or op == 0x33:
                self.use(2); self.push(c.sender if op == 0x32 else self.caller)
            elif op == 0x34: self.use(2); self.push(0)
            elif op == 0x35:
                self.use(3); i = P()
                self.push(int.from_bytes(self.data[i:i + 32].ljust(32, b'\x00'), 'big') if i < len(self.data) else 0)
            elif op == 0x36: self.use(2); self.push(len(self.data))
            elif op in (0x37, 0x39, 0x3e):
                mo = P(); so = P(); size = P()
                self.use(3 + 3 * ((size + 31) // 32))
                src = self.data if op == 0x37 else self.code if op == 0x39 else self.ret
                if op == 0x3e and so + size > len(self.ret):
                    raise OOG()
                self.mexp(mo, size)
                if size:
                    chunk = src[so:so + size] if so < len(src) else b''
                    self.mem[mo:mo + size] = chunk.ljust(size, b'\x00')
            elif op == 0x38: self.use(2); self.push(len(self.code))
            elif op == 0x3a: self.use(2); self.push(0)
            elif op == 0x3b:
                a = P(); self.use(c._access(a)); acc = c.accounts.get(a); self.push(len(acc.code) if acc else 0)
            elif op == 0x3d: self.use(2); self.push(len(self.ret))
            elif op == 0x3f:
                a = P(); self.use(c._access(a)); acc = c.accounts.get(a)
                if a in (1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 0x100) or acc is None or (not acc.code and acc.nonce == 0):
                    self.push(0)
                else:
                    self.push(int.from_bytes(keccak256(acc.code), 'big'))
            elif op == 0x42: self.use(2); self.push(c.timestamp)
            elif op == 0x43: self.use(2); self.push(c.number)
            elif op == 0x45: self.use(2); self.push(60_000_000)
            elif op == 0x46: self.use(2); self.push(c.chain_id)
            elif op == 0x47: self.use(5); self.push(0)
            elif op == 0x48: self.use(2); self.push(7)
            elif op == 0x50: self.use(2); P()
            elif op == 0x51:
                self.use(3); off = P(); self.push(int.from_bytes(self.mread(off, 32), 'big'))
            elif op == 0x52:
                self.use(3); off = P(); v = P(); self.mexp(off, 32); self.mem[off:off + 32] = v.to_bytes(32, 'big')
            elif op == 0x53:
                self.use(3); off = P(); v = P(); self.mexp(off, 1); self.mem[off] = v & 0xff
            elif op == 0x54:
                k = P(); key = (self.addr, k)
                self.use(100 if key in c.warm_slot else 2100); c.warm_slot.add(key)
                self.push(c.accounts[self.addr].storage.get(k, 0))
            elif op == 0x55:
                if self.static:
                    raise EVMError('static sstore')
                if self.gas <= 2300:
                    raise OOG()
                k = P(); v = P(); key = (self.addr, k); st = c.accounts[self.addr].storage
                cost = 0
                if key not in c.warm_slot:
                    cost += 2100; c.warm_slot.add(key)
                cur = st.get(k, 0)
                orig = c.original.setdefault(key, cur)
                if cur == v:
                    cost += 100
                elif orig == cur:
                    cost += 20000 if orig == 0 else 2900
                    if orig != 0 and v == 0:
                        c.refund += 4800
                else:
                    cost += 100
                    if orig != 0:
                        if cur == 0:
                            c.refund -= 4800
                        elif v == 0:
                            c.refund += 4800
                    if orig == v:
                        c.refund += (20000 - 100) if orig == 0 else (2900 - 100)
                self.use(cost)
                if v:
                    st[k] = v
                else:
                    st.pop(k, None)
            elif op == 0x56:
                self.use(8); d = P()
                if d not in self.jumpdests:
                    raise EVMError('bad jump')
                pc = d
            elif op == 0x57:
                self.use(10); d = P(); cond = P()
                if cond:
                    if d not in self.jumpdests:
                        raise EVMError('bad jump')
                    pc = d
            elif op == 0x58: self.use(2); self.push(pc - 1)
            elif op == 0x59: self.use(2); self.push(len(self.mem))
            elif op == 0x5a: self.use(2); self.push(self.gas)
            elif op == 0x5b: self.use(1)
            elif op == 0x5c: self.use(100); k = P(); self.push(c.transient.get((self.addr, k), 0))
            elif op == 0x5d:
                if self.static:
                    raise EVMError('static tstore')
                self.use(100); k = P(); c.transient[(self.addr, k)] = P()
            elif op == 0x5e:
                dst = P(); src = P(); size = P()
                self.use(3 + 3 * ((size + 31) // 32))
                if size:
                    self.mexp(max(dst, src), size)
                    self.mem[dst:dst + size] = bytes(self.mem[src:src + size])
            elif op == 0x5f: self.use(2); self.push(0)
            elif op in (0xf1, 0xfa):
                g = P(); to = P()
                if op == 0xf1:
                    val = P()
                    if val:
                        raise EVMError('unimplemented: value call')
                io = P(); isz = P(); oo = P(); osz = P()
                self.mexp(io, isz); self.mexp(oo, osz)
                self.use(c._access(to))
                avail = self.gas - self.gas // 64
                g = min(g, avail)
                self.use(g)
                ok, out, left = c._run(to, self.addr, self.mread(io, isz), g, b'', self.static or op == 0xfa,
                                       depth=self.depth + 1)
                self.gas += left
                self.ret = out
                if osz:
                    self.mem[oo:oo + min(osz, len(out))] = out[:osz]
                self.push(int(ok))
            elif op == 0xf3:
                off = P(); size = P(); return self.mread(off, size)
            elif op == 0xfd:
                off = P(); size = P(); raise Revert(self.mread(off, size))
            elif op == 0xfe:
                raise EVMError('invalid opcode')
            else:
                raise EVMError('unimplemented opcode 0x%02x' % op)
        return b''
