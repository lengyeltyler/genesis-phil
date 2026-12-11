const {connect}=require('../pq-12/client.cjs'),readline=require('node:readline/promises');
async function main(){
 if(!process.stdin.isTTY)throw new Error('Interactive terminal required');
 const client=connect(process.argv[2]);await client.call('info');const rl=readline.createInterface({input:process.stdin,output:process.stdout});
 try{console.log('This stops only the coordinator and locks its saved vault. The separate chain stays running; the coordinator can resume.');const approval=await rl.question('Type STOP '+client.sessionId+': ');console.log(await client.call('stop',{approval}));}finally{rl.close();}
}
main().catch(err=>{console.error(err.message);process.exitCode=1;});
