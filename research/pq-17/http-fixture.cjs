// Isolates the actual server routing with a fake workflow. No crypto/chain claim.
const path=require('node:path');
const target=process.argv[2],directory=process.argv[3],chainFile=process.argv[4];
const workflow=require.resolve(target.includes('/pq-17/')?'./workflow.cjs':'../pq-13/workflow.cjs');
require.cache[workflow]={id:workflow,filename:workflow,loaded:true,exports:{openLab:async()=>({info:()=>({locked:true,chain:31337}),close:async()=>{}})}};
process.argv=[process.execPath,target,directory,chainFile];require(target);
