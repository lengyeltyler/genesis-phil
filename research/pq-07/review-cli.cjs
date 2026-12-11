// Run with separate trusted anchor and relay packet; never reads or writes private keys.
const fs=require('node:fs'),readline=require('node:readline/promises'),{review,confirm}=require('./review.cjs');
async function main(){
 const [anchorPath,requestPath,...extra]=process.argv.slice(2);if(!anchorPath||!requestPath||extra.length)throw new Error('Usage: node review-cli.cjs TRUSTED_ANCHOR.json RELAY_REQUEST.json');
 const read=p=>{const b=fs.readFileSync(p);if(b.length>2*1024*1024)throw new Error('Input too large');return JSON.parse(b);};
 const result=await review(read(requestPath),read(anchorPath));console.log(result.display);
 const rl=readline.createInterface({input:process.stdin,output:process.stdout});
 try{const answer=await rl.question('\nTo record this review, type APPROVE followed by the full digest:\n');const receipt=confirm(result,answer);console.log(JSON.stringify(receipt,null,2));}finally{rl.close();}
}
main().catch(()=>{console.error('Review refused: invalid, stale, untrusted or unconfirmed input. No signature created.');process.exitCode=1;});
