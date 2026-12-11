// Hidden terminal input; passwords are never command-line arguments or log output.
const readline=require('node:readline'),{Writable}=require('node:stream');
function askSecret(prompt){if(!process.stdin.isTTY)throw new Error('terminal required for password');return new Promise(resolve=>{const sink=new Writable({write(_chunk,_enc,done){done();}}),rl=readline.createInterface({input:process.stdin,output:sink,terminal:true});process.stdout.write(prompt);rl.question('',answer=>{rl.close();process.stdout.write('\n');resolve(answer);});});}
module.exports={askSecret};
