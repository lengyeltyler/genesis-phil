// Same Fetch handler for the in-process test and the optional loopback HTTP demo.
const http = require('node:http');
const { relyingParty } = require('./identity.cjs');
const html = `<!doctype html><html lang="en"><meta charset="utf-8"><title>Sign in with Phil</title>
<h1>Sign in with Phil</h1><p>This local research demo verifies a holder signature against the enrolled key and checks NFT ownership.</p>
<button id="issue">Get a sign-in challenge</button><pre id="challenge"></pre>
<label>Signature (base64) <input id="signature"></label><button id="verify" disabled>Verify</button><p id="result"></p>
<script>
let current;
const api = async (path,body) => (await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})).json();
document.querySelector('#issue').onclick = async () => {
  current=await api('/challenge',{action:'signin'});
  document.querySelector('#challenge').textContent=current.message;
  document.querySelector('#verify').disabled=false;
};
document.querySelector('#verify').onclick = async () => {
  const r=await api('/verify',{action:'signin',nonce:current.nonce,signature:document.querySelector('#signature').value});
  document.querySelector('#result').textContent=r.ok?'Verified current Phil holder':'Verification failed';
};
</script></html>`;
function createSite(options, ownerOf) {
  const rp = relyingParty(options);
  return async function handle(request) {
    const url = new URL(request.url);
    if (url.origin !== options.origin) return new Response(null,{status:400});
    if (url.pathname === '/' && request.method === 'GET') return new Response(html,{headers:{'content-type':'text/html;charset=utf-8'}});
    if (request.method !== 'POST') return new Response(null,{status:405});
    const origin = request.headers.get('origin');
    if (origin && origin !== options.origin) return new Response(null,{status:403});
    try {
      const body = await request.json();
      if (url.pathname === '/challenge') {
        const c = rp.issue(body.action,body.nextKey && Buffer.from(body.nextKey,'base64'));
        return Response.json({nonce:c.nonce,message:c.message.toString('base64')});
      }
      if (url.pathname === '/verify') {
        const owns = await ownerOf(options.token) === options.account;
        const ok = owns && rp.finish(body.action,body.nonce,Buffer.from(body.signature,'base64'),
          body.nextSignature && Buffer.from(body.nextSignature,'base64'));
        return Response.json({ok},{status:ok?200:401});
      }
      return new Response(null,{status:404});
    } catch { return Response.json({ok:false},{status:400}); }
  };
}
function listen(handle,origin) {
  const url = new URL(origin);
  if (url.hostname !== '127.0.0.1') throw new Error('Loopback required');
  const server = http.createServer(async (req,res) => {
    try {
      if (req.headers.host !== url.host) {res.writeHead(400).end(); return;}
      let size=0; const chunks=[];
      for await (const c of req) {
        size+=c.length;
        if (size>32768) {res.writeHead(413).end(); return;}
        chunks.push(c);
      }
      const response=await handle(new Request(new URL(req.url,origin),{method:req.method,
        headers:req.headers,body:chunks.length?Buffer.concat(chunks):undefined}));
      res.writeHead(response.status,Object.fromEntries(response.headers));
      res.end(Buffer.from(await response.arrayBuffer()));
    } catch {res.writeHead(400).end();}
  });
  return new Promise((resolve,reject)=>server.once('error',reject).listen(Number(url.port),url.hostname,()=>resolve(server)));
}
module.exports={createSite,listen};
