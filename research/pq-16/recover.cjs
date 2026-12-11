const R=require('./recovery.cjs'),{askSecret}=require('../pq-13/secret.cjs'),readline=require('node:readline/promises');
async function main(){
 if(process.argv.includes('--help')){console.log('node recover.cjs /absolute/session-directory\nOffline inspection first. Only confirmed-stopped locks can be preserved in quarantine, after exact confirmation.');return;}
 if(!process.stdin.isTTY)throw new Error('interactive terminal required');const dir=process.argv[2],password=await askSecret('Lab unlock password for offline verification: '),plan=R.inspect(dir,password);console.log(JSON.stringify(plan,null,2));
 if(!plan.canQuarantine){console.log('No lock changes are permitted. Resolve the reported conditions without deleting saved state.');return;}
 const rl=readline.createInterface({input:process.stdin,output:process.stdout});try{const approval=await rl.question('To preserve these stopped-owner locks in quarantine, type QUARANTINE '+plan.id+': ');console.log(R.quarantine(dir,password,plan.id,approval));}finally{rl.close();}
}
main().catch(err=>{console.error('Recovery refused: '+err.message);process.exitCode=1;});
