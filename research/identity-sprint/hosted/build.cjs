const fs=require('node:fs'),path=require('node:path');
const base=__dirname, mobile=path.resolve(base,'../mobile'),signin=path.resolve(base,'../signin');
const {build}=require(require.resolve('esbuild',{paths:[mobile]}));
async function buildPilot(out,noble){
  const dir=role=>path.join(out,role);
  for(const role of ['signer','profile','gallery']){
    fs.mkdirSync(path.join(dir(role),'public'),{recursive:true});
    await build({entryPoints:[path.join(base,'worker.js')],bundle:true,format:'esm',platform:'browser',outfile:path.join(dir(role),'worker.mjs')});
  }
  await build({entryPoints:[path.join(mobile,'app.js')],bundle:true,platform:'browser',target:'safari16.4',minify:true,
    define:{PHIL_HOSTED:'true'},alias:{'phil-signer':path.resolve(noble,'src/ml-dsa.ts'),'@noble/hashes':path.join(mobile,'node_modules/@noble/hashes')},
    outfile:path.join(dir('signer'),'public/app.js')});
  let html=fs.readFileSync(path.join(mobile,'index.html'),'utf8')
    .replaceAll('Phil recovery rehearsal','Phil Sepolia signer').replace('Disposable test Phil. Keep this Safari tab and the Mac launcher open.','This signer holds the daily key for your Sepolia profile.')
    .replace('Original encrypted backup','Current encrypted recovery backup').replace('Original backup password','Current backup password')
    .replace(/<p>Rotating the daily key.*?button>/,'<button id="rotateDaily" hidden>Rotate daily key</button>').replace('Connecting to your Mac…','Reading Sepolia…')
    .replace(/<section id="(new|restore|actions|check)">/g,'<section id="$1" hidden>')
    .replace('Waiting for pairing.','Loading signer…');
  fs.writeFileSync(path.join(dir('signer'),'public/index.html'),html);
  fs.copyFileSync(path.join(signin,'index.html'),path.join(dir('profile'),'public/index.html'));
  fs.copyFileSync(path.join(base,'client.js'),path.join(dir('profile'),'public/client.js'));
  fs.copyFileSync(path.join(base,'../gallery/index.html'),path.join(dir('gallery'),'public/index.html'));
  fs.copyFileSync(path.join(base,'client.js'),path.join(dir('gallery'),'public/client.js'));
}
if(require.main===module)buildPilot(process.argv[2],process.env.PHIL_NOBLE_SRC).catch(e=>{console.error(e);process.exitCode=1;});
module.exports=buildPilot;
