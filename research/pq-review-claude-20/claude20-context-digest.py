import json,hashlib,sys
d=json.load(open(sys.argv[1]))['context_inputs']
def u16(k): return k.encode('utf-16-be')
def canon(x):
    if isinstance(x,list): return '['+','.join(canon(v) for v in x)+']'
    if isinstance(x,dict): return '{'+','.join(json.dumps(k,ensure_ascii=False)+':'+canon(x[k]) for k in sorted(x,key=u16))+'}'
    return json.dumps(x,ensure_ascii=False,separators=(',',':'))
def h(s): return hashlib.sha256(s.encode('utf-8')).hexdigest()
def ctx(scope,store):
    return h(canon({'domain':'Phil.PQ18.Encrypted.v3','envelope':'Phil.PQ18.SealedJournal.v3','record':'Phil.PQ18.SealedJournalRecord.v3',
                    'scopeHash':h(canon(scope)),'stage':'Phil.PQ18.SealedJournalStage.v3','storeId':store}))
a=ctx(d['scope'],d['storeId']); b=ctx(d['weirdScope'],d['weirdStoreId'])
# code-point ordering (wrong for astral keys) to show the order matters
def canon_cp(x):
    if isinstance(x,list): return '['+','.join(canon_cp(v) for v in x)+']'
    if isinstance(x,dict): return '{'+','.join(json.dumps(k,ensure_ascii=False)+':'+canon_cp(x[k]) for k in sorted(x))+'}'
    return json.dumps(x,ensure_ascii=False,separators=(',',':'))
cp=h(canon({'domain':'Phil.PQ18.Encrypted.v3','envelope':'Phil.PQ18.SealedJournal.v3','record':'Phil.PQ18.SealedJournalRecord.v3','scopeHash':h(canon_cp(d['weirdScope'])),'stage':'Phil.PQ18.SealedJournalStage.v3','storeId':d['weirdStoreId']}))
print('fixture', a, a==d['contextDigest'])
print('unicode', b, b==d['weirdDigest'])
print('codepoint-order', cp, cp==d['weirdDigest'])
