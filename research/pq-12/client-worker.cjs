// Test client: gets no keys, never prints connection credentials.
const {connect}=require('./client.cjs');
process.on('message',async input=>{try{const result=await connect(input.file).call(input.action,input.params);if(input.crashAfterResponse)process.exit(23);process.send({result},()=>process.exit(0));}catch(err){process.send({error:err.message},()=>process.exit(1));}});
