// Idealized causal cross-layer allocation experiment; byte budget from observed resident experts.
function run(events){
 const st=events[0],L=st.layers,E=st.experts_per_layer,N=L*E,bytes=st.layer_bytes,initial=events.find(e=>e.event==="state"&&e.residency),res=Int32Array.from(initial.residency);
 let quota=Array(L).fill(0),budget=0,windows=0,rows=0,groups=0,actual=0,actualGroups=0;
 const policies=[{name:"fixed",interval:1},{name:"global-1",interval:1},{name:"global-8",interval:8},{name:"global-32",interval:32},{name:"global-128",interval:128}].map(p=>({...p,heat:new Float64Array(N),cache:new Uint8Array(N),hits:0,groupHits:0,loads:0,loadBytes:0,crossLayerBytes:0,allocationSum:Array(L).fill(0),lastBudget:-1,lastQuota:null}));
 for(const p of policies){for(const [i,v] of st.usage)p.heat[i]=v;for(let i=0;i<N;i++)p.cache[i]=res[i]>=0?1:0;}
 function allocate(p,w){
  const fixed=p.name==="fixed",changed=p.lastBudget!==budget||!p.lastQuota||quota.some((q,l)=>q!==p.lastQuota[l]);
  if(!fixed&&!changed&&(w-1)%p.interval!==0)return;
  const target=new Uint8Array(N),counts=Array(L).fill(0),oldCounts=Array(L).fill(0);
  for(let i=0;i<N;i++)if(p.cache[i])oldCounts[Math.floor(i/E)]++;
  if(fixed){for(let l=0;l<L;l++){let ids=Array.from({length:E},(_,j)=>l*E+j);ids.sort((a,b)=>p.heat[b]-p.heat[a]||p.cache[b]-p.cache[a]||a-b);for(let j=0;j<quota[l];j++)target[ids[j]]=1;}}
  else {let ids=Array.from({length:N},(_,i)=>i);ids.sort((a,b)=>p.heat[b]/bytes[Math.floor(b/E)]-p.heat[a]/bytes[Math.floor(a/E)]||p.cache[b]-p.cache[a]||a-b);let left=budget;for(const i of ids){let b=bytes[Math.floor(i/E)];if(b<=left){target[i]=1;left-=b;}}}
  for(let i=0;i<N;i++)if(target[i]){let l=Math.floor(i/E);counts[l]++;if(!p.cache[i]){p.loads++;p.loadBytes+=bytes[l];}}
  for(let l=0;l<L;l++)p.crossLayerBytes+=Math.max(0,counts[l]-oldCounts[l])*bytes[l];
  p.cache=target;p.lastBudget=budget;p.lastQuota=quota.slice();
 }
 for(const e of events){
  if(e.event==="state"){if(e.residency)res.set(e.residency);else for(const [i,v] of e.delta)res[i]=v;quota.fill(0);budget=0;for(let i=0;i<N;i++)if(res[i]>=0){let l=Math.floor(i/E);quota[l]++;budget+=bytes[l];}}
  else if(e.event==="window_begin"){windows++;for(const p of policies){allocate(p,windows);for(let i=0;i<N;i++)if(p.cache[i])p.allocationSum[Math.floor(i/E)]++;}}
  else if(e.event==="demand"){let seen=new Map();for(let j=0;j<e.ids.length;j++){if(e.ids[j]<0)continue;let i=e.layer*E+e.ids[j];rows++;if(e.kind[j]===0)actual++;seen.set(i,(seen.get(i)??true)&&e.kind[j]===0);for(const p of policies){p.hits+=p.cache[i];p.heat[i]+=1;}}groups+=seen.size;for(const [i,hit] of seen){actualGroups+=Number(hit);for(const p of policies)p.groupHits+=p.cache[i];}}
  else if(e.event==="adapt_round"){for(const p of policies)for(let i=0;i<N;i++)p.heat[i]*=.98;}
 }
 return {windows,rows,groups,observed:{rowHit:actual/rows,groupHit:actualGroups/groups},policies:policies.map(p=>({name:p.name,interval:p.interval,rowHit:p.hits/rows,groupHit:p.groupHits/groups,loads:p.loads,loadBytes:p.loadBytes,crossLayerGrowthBytes:p.crossLayerBytes,meanAllocation:p.allocationSum.map(x=>x/windows)})),limitations:["Idealized immediate placement before each window, no copy latency or cap","Fixed and global policies use identical causal row heat and decay 0.98, no prompt seeding","Budget is sum of observed resident blob bytes, not physical slot allocator capacity","Global allocation is greedy benefit per byte, not exact knapsack","Growth bytes include budget changes, not just cross-layer transfers"]};
}
if(typeof module!=="undefined")module.exports={run};
if(typeof require!=="undefined"&&require.main===module){const fs=require("node:fs"),z=require("node:zlib");const raw=z.gunzipSync(fs.readFileSync(process.argv[2]));const result=run(raw.toString().trimEnd().split("\n").map(JSON.parse));fs.writeFileSync(process.argv[3],JSON.stringify(result,null,2)+"\n");}
