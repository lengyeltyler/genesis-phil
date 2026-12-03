// Execute only on the owner's Mac. Wrangler authenticates to the owner's Cloudflare account.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {spawnSync}=require('node:child_process');
const settings=require('./settings.cjs'),build=require('./build.cjs');
async function deploy(){
  const out=fs.mkdtempSync(path.join(os.tmpdir(),'phil-hosted-'));
  await build(out,process.env.PHIL_NOBLE_SRC);
  function wr(args,capture=false,cwd=out){
    const r=spawnSync('npx',['--yes','wrangler@4.76.0',...args],{cwd,encoding:'utf8',stdio:capture?['inherit','pipe','inherit']:'inherit',
      env:{...process.env,WRANGLER_SEND_METRICS:'false',NO_COLOR:'1'}});
    if(r.status!==0)throw Error('Cloudflare command failed: '+args.slice(0,2).join(' '));
    return r.stdout;
  }
  const gallery=process.env.PHIL_GALLERY==='1';
  let prior;
  if(!gallery){
  const file=path.join(os.homedir(),'.phil-sprint5-site','profiles.json');
  prior=new Map(JSON.parse(fs.readFileSync(file,'utf8'))).get(settings.account);
  if(typeof prior!=='string'||!prior.trim()||prior.length>64)throw Error('Could not locate the existing Sprint 5 profile. Check its local data directory.');
  }
  const name=gallery?'phil-gallery-s7-db':'phil-profile-s6-db';
  const list=()=>JSON.parse(wr(['d1','list','--json'],true)).find(db=>db.name===name);
  // A signed-in account can proceed unattended. Otherwise Wrangler opens the owner's browser.
  let db;try{db=list();}catch{wr(['login']);db=list();}
  if(!db){wr(['d1','create',name]);db=list();}
  if(!db?.uuid)throw Error('Could not identify pilot database.');
  for(const role of [gallery?'gallery':'profile','signer']){
    const dir=path.join(out,role),cfg={name:settings[role],main:'worker.mjs',no_bundle:true,compatibility_date:'2025-12-01',
      workers_dev:true,preview_urls:false,assets:{directory:'./public',binding:'ASSETS',run_worker_first:true},vars:{ROLE:role}};
    if(role!=='signer')cfg.d1_databases=[{binding:'DB',database_name:name,database_id:db.uuid}];
    fs.writeFileSync(path.join(dir,'wrangler.json'),JSON.stringify(cfg));
    if(role!=='signer'){
      const migration=gallery?fs.readFileSync(path.join(__dirname,'../gallery/schema.sql'),'utf8'):fs.readFileSync(path.join(__dirname,'schema.sql'),'utf8')+
        "INSERT OR IGNORE INTO profiles VALUES('"+settings.account+"',CAST(X'"+Buffer.from(prior).toString('hex')+"' AS TEXT));";
      const sql=path.join(dir,'init.sql');fs.writeFileSync(sql,migration,{mode:0o600});
      try{wr(['d1','execute',name,'--remote','--file',sql,'--yes'],false,dir);}finally{fs.unlinkSync(sql);}
    }
    // First deployment may prompt the owner to register their workers.dev subdomain.
    wr(['deploy'],false,dir);
  }
  let origin;
  if(gallery)origin='https://phil-signer-s6.snake-scoreboard.workers.dev';
  else{
  const {createInterface}=require('node:readline/promises');
  const terminal=createInterface({input:process.stdin,output:process.stdout});
  try{origin=new URL((await terminal.question('Paste the deployed phil-signer-s6 HTTPS URL printed above: ')).trim()).origin;}finally{terminal.close();}
  }
  if(!/^https:\/\/phil-signer-s6\.[a-z0-9-]+\.workers\.dev$/.test(origin))throw Error('Unexpected signer address.');
  const profile=origin.replace('://phil-signer-s6.', '://phil-profile-s6.');
  async function post(host,route,body){
    const res=await fetch(host+route,{method:'POST',headers:{origin:host,'content-type':'application/json'},body:JSON.stringify(body)});
    if(!res.ok)throw Error('Public service check failed at '+host+route+' ('+res.status+'). Rerun setup to retry.');
    return res.json();
  }
  const state=await post(origin,'/api',{action:'status'}),config=await post(profile,'/config',{});
  if(state.account!==settings.account||state.collection!==settings.collection||state.siteOrigin!==profile||config.signerOrigin!==origin)throw Error('Public pilot configuration differs.');
  if(gallery){
    const galleryOrigin=origin.replace('://phil-signer-s6.', '://phil-gallery-s7.');
    const config=await post(galleryOrigin,'/config',{});
    if(config.signerOrigin!==origin||config.signerFragment!=='/#gallery'||state.galleryOrigin!==galleryOrigin)throw Error('Gallery and signer configuration differ.');
    console.log('Sprint 7 gallery ready:',galleryOrigin);
  }
  console.log('Bookmark the profile on your iPad:',profile,'\nCurrent Sepolia epoch:',state.epoch);
  fs.writeFileSync(process.env.PHIL_ORIGIN_FILE,origin,{mode:0o600});
}
deploy().catch(e=>{console.error(e.message);process.exitCode=1;});
