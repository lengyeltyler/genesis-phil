'use strict';
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const {randomBytes} = require('node:crypto');
const {fork,spawn} = require('node:child_process');
// Use the offline replay's pinned public projection. Never expose the source transcript.
const records = JSON.stringify(require('../replay/records.cjs')).replace(/</g,'\\u003c');
const guided=process.argv.includes('--guided');
if(guided && (!process.stdin.isTTY || !process.stdout.isTTY || process.argv.includes('--transfer'))){
  console.error('Guided rehearsal requires its own interactive terminal. No run started.');
  process.exit(1);
}
const transfer=guided||process.argv.includes('--transfer');
const page = transfer ? fs.readFileSync(path.join(__dirname,'transfer.html'),'utf8')
  .replace('The launcher runs one fixed transfer automatically.',guided?
    'Review both signatures and the final submission in Terminal. This page cannot approve a payment.':
    'The launcher runs one fixed transfer automatically.') : fs.readFileSync(path.join(__dirname,'index.html'),'utf8')
  .replace('<!-- activity records -->',()=>records);
const ethersBundle = fs.readFileSync(path.join(__dirname,'../pq-01/node_modules/ethers/dist/ethers.umd.min.js'));
const replacement = fs.readFileSync(path.join(__dirname,'Phil-Replacement.html'));
const route = '/'+randomBytes(24).toString('hex')+'/';
const started = new Date().toISOString();
let state = {started,phase:'starting'}, host, worker, closing=false;
let pending=null, sequence=0;
function finish(code,result){
  if(!pending)return;
  const {res,timer}=pending;
  pending=null;
  clearTimeout(timer);
  res.writeHead(code,{'Content-Type':'application/json'}).end(JSON.stringify(result??null));
}
function requestReview(req,res){
  const reject=code=>res.writeHead(code,{Connection:'close'}).end();
  const size=Number(req.headers['content-length']);
  if(req.headers.origin!=='http://'+host || req.headers['content-type']!=='application/json' ||
     req.headers['transfer-encoding'] || req.headers['content-encoding'] ||
     !Number.isInteger(size) || size<1 || size>256)return reject(400);
  const chunks=[];
  req.setTimeout(5000,()=>req.destroy());
  req.on('data',chunk=>chunks.push(chunk));
  req.on('error',()=>res.destroy());
  req.on('end',()=>{
    req.setTimeout(0);
    if(closing||state.phase!=='ready'||!worker.connected)return reject(503);
    if(pending)return reject(409);
    const raw=Buffer.concat(chunks).toString('utf8');
    let input;
    try{input=JSON.parse(raw)}catch{return reject(400)}
    const {type,recipient,amount}=input??{};
    // Exact wire shape rejects duplicate fields and all policy, gas and nonce overrides.
    if(raw!==JSON.stringify({type,recipient,amount}) || !['eth','token'].includes(type) ||
       typeof recipient!=='string'||!/^0x[0-9a-fA-F]{40}$/.test(recipient) ||
       typeof amount!=='string'||!(/^[1-9][0-9]{0,77}$/).test(amount))return reject(400);
    const id=++sequence;
    pending={id,res,timer:setTimeout(()=>finish(504),8000)};
    worker.send({id,type,recipient,amount},err=>{if(err&&pending?.id===id)finish(503)});
  });
}
const server = http.createServer((req,res)=>{
  res.setHeader('Cache-Control','no-store');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Content-Security-Policy',"default-src 'none'; connect-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'");
  if(req.headers.host!==host || (req.headers.origin && req.headers.origin!=='http://'+host) ||
     req.headers['sec-fetch-site']==='cross-site')return res.writeHead(404).end();
  if(transfer && (req.method!=='GET'||![route,route+'snapshot'].includes(req.url)))return res.writeHead(404).end();
  if(req.url===route+'review' && req.method==='POST')return requestReview(req,res);
  if(req.method!=='GET' ||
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
  finish(503);
  if(guided && worker?.connected)worker.disconnect();
  if(transfer && worker?.connected)console.log('Viewer stopped. Waiting for the fixed run and signer cleanup.');
  if(!transfer && worker?.connected && state.phase==='ready')worker.disconnect();
}
process.on('SIGINT',stop);
process.on('SIGTERM',stop);
server.listen(0,'127.0.0.1',()=>{
  host='127.0.0.1:'+server.address().port;
  const url='http://'+host+route;
  if(guided)console.log('Guided rehearsal · Disposable local ETH only. Return here for three decisions. Never enter wallet secrets.');
  else if(transfer)console.log('Fixed automatic transfer on a new in-memory chain only. No real funds.');
  console.log('Phil • Disposable activity view\n'+url+'\nRead-only for 15 minutes. Press Ctrl+C to close.');
  setTimeout(stop,900000).unref();
  if(process.argv.includes('--open') && process.platform==='darwin'){
    spawn('/usr/bin/open',[url],{stdio:'ignore'}).on('error',()=>console.log('Open the printed local URL.'));
  }
  // Separate process group lets terminal Ctrl+C close the viewer without interrupting cleanup.
  worker=fork(path.join(__dirname,transfer?'transfer.cjs':'collect.cjs'),guided?['--guided']:[],{
    detached:true,stdio:['ignore','ignore','ignore','ipc'],execArgv:[],
    env:{HOME:process.env.HOME,PATH:process.env.PATH,TMPDIR:process.env.TMPDIR}
  });
  if(transfer){
    let cleaned=false,stopped,waiting=false;
    const terminal=guided?require('node:readline').createInterface({
      input:process.stdin,output:process.stdout,historySize:0
    }):null;
    terminal?.on('line',line=>{
      if(!waiting||closing||!worker.connected)return;
      waiting=false;
      worker.send(line.length<=128?line:'',err=>{if(err)stop()});
    });
    terminal?.on('SIGINT',stop);
    terminal?.on('close',()=>{if(worker.connected)stop()});
    worker.on('message',data=>{
      if(guided && data.prompt){
        if(closing)return;
        waiting=true;
        state={...state,phase:'waiting',action:data.action};
        console.log('\n'+data.display+'\n\nTo proceed, copy the entire line below within 90 seconds.');
        console.log('Press Enter without a command to cancel. Any mismatch stops this run.\n'+data.command);
        terminal.setPrompt('Decision > ');
        terminal.prompt();
      }else if(guided && data.stopped){
        stopped=data.stopped;
        waiting=false;
        state={...state,phase:'stopping'};
      }else if(data.phase==='cleaned')cleaned=true;
      else state={...data,started};
    });
    worker.on('error',()=>{state={started,phase:'failed'}});
    worker.on('close',code=>{
      waiting=false;
      terminal?.close();
      const ok=code===0 && cleaned;
      const phase=ok?(stopped||(state.phase==='confirmed_local'?'complete':'failed')):'failed';
      state={...state,phase};
      if(phase==='failed')process.exitCode=1;
      console.log(phase==='failed'?'Incomplete run. No automatic retry. Check temporary storage.':
        (stopped?'Run '+stopped+'. No payment submitted.':'Local payment verified.')+' Temporary signer stores removed.');
    });
    return;
  }
  worker.on('message',data=>{
    if(data.ready){
      if(closing||state.drafts?.length!==3||!state.drafts.every(d=>d.state==='reviewed')){
        worker.disconnect();
        return;
      }
      state={...state,phase:'ready',finished:new Date().toISOString()};
      console.log('Signer stores removed. Unsigned proof review available.');
    }else if(data.id!==undefined){
      if(data.id===pending?.id)finish(data.result?200:422,data.result);
    }else state={...data,started,phase:'collecting'};
  });
  function failed(){
    finish(503);
    state={started,phase:'failed'};
    if(!closing){
      console.error('Lab unavailable. Check the PQ-01 and PQ-07 dependencies and temporary storage.');
      process.exitCode=1;
    }
  }
  worker.on('error',failed);
  worker.on('close',failed);
});
