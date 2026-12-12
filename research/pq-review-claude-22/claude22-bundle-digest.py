#!/usr/bin/env python3
# Claude review 22: independent ReviewBundle.v2 (nonce included) digest and inventory digest check.
# Usage: python3 -I claude22-bundle-digest.py <dump-dir>
import hashlib, json, os, sys
d = sys.argv[1]
bundle = json.load(open(os.path.join(d, 'bundle.json'), encoding='utf-8'))
recorded = open(os.path.join(d, 'bundleDigest.txt')).read().strip()

def u16(k): return k.encode('utf-16-be')
def canon(x, order):
    if isinstance(x, list): return '[' + ','.join(canon(v, order) for v in x) + ']'
    if isinstance(x, dict):
        return '{' + ','.join(json.dumps(k, ensure_ascii=False) + ':' + canon(x[k], order) for k in sorted(x, key=order)) + '}'
    return json.dumps(x, ensure_ascii=False, separators=(',', ':'))
h = lambda s: hashlib.sha256(s.encode('utf-8')).hexdigest()

ours = h(canon(bundle, u16))
print('bundleDigest', ours, 'match' if ours == recorded else 'MISMATCH')
names = [e['name'] for e in bundle['inventory']]
print('entries', len(names), 'sorted_utf16', names == sorted(names, key=u16), 'unique', len(set(names)) == len(names))
bad = 0
for e in bundle['inventory']:
    p = os.path.join(d, e['name'].replace('/', '__'))
    if e['type'] == 'absent':
        ok = e['digest'] is None and e['size'] == 0 and not os.path.exists(p)
    else:
        b = open(p, 'rb').read()
        ok = e['digest'] == hashlib.sha256(b).hexdigest() and e['size'] == len(b)
    bad += not ok
    print(('ok ' if ok else 'BAD'), e['type'], e['size'], e['name'])
print('inventory_mismatches', bad)
print('nonce', bundle.get('nonce'))
print('schema', bundle['schema'], 'generation', bundle['generation'], 'classification', bundle['classification'],
      'contextDigest', bundle['evidence']['contextDigest'][:16])
