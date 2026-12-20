'use strict';
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const {randomBytes} = require('node:crypto');
const {fork,spawn} = require('node:child_process');
const page = fs.readFileSync(path.join(__dirname,'index.html'));
const ethersBundle = fs.readFileSync(path.join(__dirname,'../pq-01/node_modules/ethers/dist/ethers.umd.min.js'));
const replacement = fs.readFileSync(path.join(__dirname,'Phil-Replacement.html'));
const route = '/'+randomBytes(24).toString('hex')+'/';
const started = new Date().toISOString();
let state = {started,phase:'starting'}, host, worker, closing=false;
const server = http.createServer((req,res)=>{
  res.setHeader('Cache-Control','no-store');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Content-Security-Policy',"default-src 'none'; connect-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'");
  if(req.headers.host!==host || (req.headers.origin && req.headers.origin!=='http://'+host) ||
     req.headers['sec-fetch-site']==='cross-site' || req.method!=='GET' ||
     ![route,route+'snapshot',route+'replacement',route+'ethers.js'].includes(req.url)) {
    res.writeHead(404).end();
    return;
  }
  if(req.url===route+'ethers.js'){
    res.setHeader('Content-Type','text/javascript; charset=utf-8');
    return res.end(ethersBundle);
  }
  const html = req.url!==route+'snapshot';
  res.setHeader('Content-Type',html?'text/html; charset=utf-8':'application/json');
  if(!html) return res.end(JSON.stringify(state));
  res.end(req.url===route?page:replacement);
});
function stop(){
  if(closing)return;
  closing=true;
  server.close();
  server.closeAllConnections();
  if(worker && worker.exitCode===null)console.log('Waiting for the disposable lab to finish cleanup.');
}
process.on('SIGINT',stop);
process.on('SIGTERM',stop);
server.listen(0,'127.0.0.1',()=>{
  host='127.0.0.1:'+server.address().port;
  const url='http://'+host+route;
  console.log('Phil • Disposable activity view\n'+url+'\nRead-only for 15 minutes. Press Ctrl+C to close.');
  setTimeout(stop,900000).unref();
  if(process.argv.includes('--open') && process.platform==='darwin'){
    spawn('/usr/bin/open',[url],{stdio:'ignore'}).on('error',()=>console.log('Open the printed local URL.'));
  }
  // Separate process group lets terminal Ctrl+C close the viewer without interrupting cleanup.
  worker=fork(path.join(__dirname,'collect.cjs'),[],{
    detached:true,stdio:['ignore','ignore','ignore','ipc'],execArgv:[],
    env:{HOME:process.env.HOME,PATH:process.env.PATH,TMPDIR:process.env.TMPDIR}
  });
  worker.on('message',data=>{state={...data,started,phase:'collecting'};});
  worker.on('error',()=>{state={started,phase:'failed'};});
  worker.on('close',code=>{
    if(code!==0 || state.drafts?.length!==3 || !state.drafts.every(d=>d.state==='reviewed')){
      state={started,phase:'failed'};
      console.error('Lab unavailable. Check the PQ-01 and PQ-07 dependencies and temporary storage.');
      process.exitCode=1;
    } else {
      state={...state,phase:'closed',finished:new Date().toISOString()};
      console.log('Reviews complete. Lab closed. Showing the final snapshot.');
    }
  });
});
