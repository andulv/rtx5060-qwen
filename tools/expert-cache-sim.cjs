// Offline fixed-route research simulator, schema 1.
function simulate(events, options = {}) {
  const dynamic = options.dynamic !== false, recordedProtection = options.recordedProtection !== false;
  const start=events[0];
  let end=events.at(-1),partial=false;
  if(start.event!=="start"||start.schema!==1) throw Error("Unsupported trace");
  if(end.event!=="end"){
    if(!options.allowPartial) throw Error("Incomplete trace: use --allow-partial for complete-window prefix only");
    let open=false,n=0;
    for(const e of events){if(e.event==="window_begin"){if(open)throw Error("Nested window");open=true;}
      if(e.event==="window_end"){if(!open||!e.ok||!e.complete_routes)throw Error("Incomplete window");open=false;n++;}}
    if(open||!n)throw Error("Partial trace ends inside a window");
    partial=true;
    end={event:"end",complete_windows:n,open_window:false};
  }
  if(end.open_window) throw Error("Incomplete window at footer");
  const L=start.layers,E=start.experts_per_layer,N=L*E,bytes=start.layer_bytes;
  if(start.across_layers) throw Error("Cross-layer swaps not supported");
  const initial=events.find(e=>e.event==="state"&&e.residency);
  const quotas=Array(L).fill(0), observed=Int32Array.from(initial.residency), snapshot=Int32Array.from(observed);
  for(let i=0;i<N;i++)if(observed[i]>=0){quotas[Math.floor(i/E)]++;if(start.slot_bytes[observed[i]]<bytes[Math.floor(i/E)])throw Error("Invalid initial slot");}
  const policies=(options.policies || [
    {name:"initial-static",static:true},
    {name:"decay-085",decay:.85,min:2,margin:1.5,cap:Infinity},
    {name:"hysteresis-3",decay:.85,min:2,margin:3,cap:Infinity},
    {name:"cap-27",decay:.85,min:2,margin:1.5,cap:27},
    {name:"slow-decay-095",decay:.95,min:2,margin:3,cap:Infinity},
    {name:"two-window",decay:.85,min:2,margin:1.5,cap:Infinity,repeat:true},
    {name:"group-cost",decay:.85,min:1,margin:1.5,cap:Infinity,groups:true}
  ]).map(p=>({...p}));
  function layerValues(vector,scalar,lo,hi,label){
    if(vector==null||vector.length===0) return Array(L).fill(scalar);
    if(!Array.isArray(vector)||vector.length!==L||vector.some(v=>!Number.isFinite(v)||v<lo||v>hi))
      throw Error("Invalid "+label+" vector");
    return vector.slice();
  }
  for(const p of policies){
    p.decay=p.decay??start.adapt_decay??.85;
    p.margin=p.margin??start.promotion_margin??1.5;
    p.min=p.min??2;p.cap=p.cap??Infinity;
    if(!Number.isFinite(p.decay)||p.decay<0||p.decay>1||!Number.isFinite(p.margin)||p.margin<0)
      throw Error("Invalid policy scalar: "+p.name);
    p.decays=layerValues(p.decayByLayer,p.decay,0,1,"decay");
    p.margins=layerValues(p.marginByLayer,p.margin,0,1e6,"margin");
  }
  function stats(){return {rows:0,hits:0,groups:0,hitGroups:0,planned:0,plannedBytes:0,ready:0,readyBytes:0,evicted:0,loadedEvictions:0,unusedEvictions:0,resizeIn:0,resizeOut:0,resizeBytes:0,perLayer:Array.from({length:L},()=>[0,0,0,0,0,0,0,0]),parts:[{rows:0,hits:0,groups:0,hitGroups:0,planned:0,plannedBytes:0},{rows:0,hits:0,groups:0,hitGroups:0,planned:0,plannedBytes:0}]};}
  const actual=stats(),replay=stats(), split=Math.floor(end.complete_windows/2);
  for(const p of policies){p.res=Int32Array.from(observed);p.heat=new Float32Array(N);for(const [i,v] of start.usage)p.heat[i]=v;p.last=new Int32Array(N).fill(-2);p.prev=new Int32Array(N).fill(-3);p.stats=stats();p.pending=new Map();p.admitted=new Map();p.evictedPending=new Set();}
  const allCounts=new Uint32Array(N),trainCounts=new Uint32Array(N);
  let quotaNow=quotas.slice(), minLogical=Infinity,maxLogical=0,logicalOverSlots=0,quotaChanges=0,resizeDuringPending=0;
  const demands=[];const sizes=new Set(),capacities=new Set(),reasons={},checkpoints=[],seedCheckpoints=[],roundChecks=[];
  let residencyCorrections=0,slotIdentityCorrections=0,zeroMoveRounds=0,zeroMoveCandidateRounds=0;
  const f32=Math.fround;
  function usageError(h,entries){const ref=new Float32Array(N);for(const [i,v] of entries)ref[i]=v;let err=0,sum=0,max=0;for(let i=0;i<N;i++){const d=Math.abs(h[i]-ref[i]);err+=d;sum+=Math.abs(ref[i]);max=Math.max(max,d);}return {relativeL1:err/(sum||1),maxAbs:max};}
  function baselinePolicy(){return policies.find(p=>p.name==="recorded-policy")||policies.find(p=>p.name==="decay-085");}
  let seq=0,window=0,layerCount=0,complete=0,protectedCount=0,protectedNow=new Set(),quotaMismatch=0,slotChanges=0,snapshotCorrections=0,classificationMismatch=0,unknownKinds=0;
  const admitted=new Map(), actualPending=new Map();
  function record(s,e,ids,counts,hit){const part=s.parts[e.window<=split?0:1],lay=s.perLayer[e.layer];for(let j=0;j<ids.length;j++){let c=counts[j],h=hit(ids[j],j);s.rows+=c;s.groups++;part.rows+=c;part.groups++;lay[0]+=c;lay[2]++;if(h){s.hits+=c;s.hitGroups++;part.hits+=c;part.hitGroups++;lay[1]+=c;lay[3]++;}}}
  function planStats(s,e,m){const b=bytes[Math.floor(m[0]/E)],part=s.parts[e.window<=split?0:1];s.planned++;s.plannedBytes+=b;part.planned++;part.plannedBytes+=b;const l=s.perLayer[Math.floor(m[0]/E)];l[4]++;l[5]+=b;}
  function evict(s,active,i){s.evicted++;if(active.has(i)){s.loadedEvictions++;if(!active.get(i))s.unusedEvictions++;}active.delete(i);}
  function reserved(i){return recordedProtection&&protectedNow.has(i);}
  function seed(p,e){if(!e.applied||p.static||e.tokens<=0)return;const h=p.heat;const top=e.hist.filter(([i,c])=>c>0&&p.res[i]<0&&!reserved(i)).sort((a,b)=>b[1]-a[1]||a[0]-b[0]).slice(0,32);const allow=new Set(top.map(x=>x[0]));const scale=f32(64/e.tokens);for(let i=0;i<N;i++)h[i]=f32(h[i]*f32(.3));for(const [i,c] of e.hist)if(p.res[i]>=0||reserved(i)||allow.has(i))h[i]=f32(h[i]+f32(scale*f32(c)));}
  function rank(p,e){if(p.static)return [];const swaps=[],h=p.heat;for(let l=0;l<L;l++){const c=[],v=[];for(let i=l*E;i<(l+1)*E;i++){if(reserved(i))continue;if(p.res[i]>=0)v.push(i);else if(h[i]>=p.min&&(!p.repeat||p.last[i]>=e.window-3&&p.prev[i]>=e.window-6))c.push(i);}if(!c.length||!v.length)continue;c.sort((a,b)=>h[b]-h[a]||a-b);v.sort((a,b)=>h[a]-h[b]||a-b);for(let j=0;j<Math.min(c.length,v.length);j++){let gain=f32(h[c[j]]-h[v[j]]);if(h[c[j]]<f32(h[v[j]]+f32(p.margins[l])))break;swaps.push([c[j],v[j],p.res[v[j]],gain*(p.groups?1/bytes[l]:1)]);}}
    swaps.sort((a,b)=>b[3]-a[3]||a[0]-b[0]);return swaps.slice(0,Math.min(e.cap,p.cap));}
  // Exogenous budget changes: use observed layer slot allocation, not observed expert identities.
  // Pending evicted slots remain allocated to their layer until the copy completes.
  function resize(target){
    if(!dynamic||target.every((v,l)=>v===quotaNow[l]))return;
    quotaChanges++;
    for(const p of policies){
      if(p.pending.size&&[...p.pending.values()].some(m=>m.length))resizeDuringPending++;
      for(let l=0;l<L;l++){
        if(target[l]===quotaNow[l])continue;
        const incoming=new Set(),outgoing=new Set();let holes=0;
        for(const [key,moves] of p.pending)for(const m of moves)if(Math.floor(m[0]/E)===l){incoming.add(m[0]);outgoing.add(m[1]);if(p.evictedPending.has(key))holes++;}
        const resident=[],missing=[];for(let i=l*E;i<(l+1)*E;i++){if(p.res[i]>=0)resident.push(i);else if(!incoming.has(i)&&!outgoing.has(i))missing.push(i);}
        const score=i=>p.static?-start.prior_rank[i]:p.heat[i];
        const excess=resident.length+holes-target[l];
        if(excess>0){
          const victims=resident.filter(i=>!outgoing.has(i)).sort((a,b)=>score(a)-score(b)||b-a);
          if(victims.length<excess)throw Error("Resize conflicts with pending moves");
          for(const i of victims.slice(0,excess)){p.res[i]=-1;p.admitted.delete(i);p.stats.resizeOut++;}
        }else if(excess<0){
          missing.sort((a,b)=>score(b)-score(a)||a-b);
          if(missing.length< -excess)throw Error("Not enough resize candidates");
          for(const i of missing.slice(0,-excess)){p.res[i]=0;p.stats.resizeIn++;p.stats.resizeBytes+=bytes[l];p.stats.perLayer[l][7]+=bytes[l];}
        }
      }
    }
    quotaNow=target.slice();
  }
  let round=-1;
  for(const e of events){
    if(e.seq!==++seq)throw Error("Sequence gap at "+seq);
    if(e.event==="state"){
      if(e.residency)snapshot.set(e.residency);else for(const [i,v] of e.delta)snapshot[i]=v;
      for(let i=0;i<N;i++)if(observed[i]!==snapshot[i]){snapshotCorrections++;if((observed[i]>=0)!==(snapshot[i]>=0))residencyCorrections++;else slotIdentityCorrections++;observed[i]=snapshot[i];}
      sizes.add(e.slots);capacities.add(e.cache_bytes);reasons[e.reason]=(reasons[e.reason]||0)+1;
      protectedNow=new Set(e.protected);protectedCount=Math.max(protectedCount,protectedNow.size);
      if(e.stage===0){const q=Array(L).fill(0);for(let i=0;i<N;i++)if(observed[i]>=0)q[Math.floor(i/E)]++;if(q.some((v,l)=>v!==quotas[l]))quotaMismatch++;}
      if(e.slots!==initial.slots)slotChanges++;
      const q=Array(L).fill(0),occupied=new Set();
      for(let i=0;i<N;i++)if(observed[i]>=0){q[Math.floor(i/E)]++;occupied.add(observed[i]);}
      for(const pending of actualPending.values())if(pending.evicted)for(const m of pending.moves)
        if(!occupied.has(m[2])){q[Math.floor(m[0]/E)]++;occupied.add(m[2]);}
      const logical=q.reduce((a,b)=>a+b,0);minLogical=Math.min(minLogical,logical);maxLogical=Math.max(maxLogical,logical);
      if(logical>e.slots)logicalOverSlots++;
      if(logical>e.slots&&dynamic)throw Error("Logical quota exceeds recorded slots");
      resize(q);
    }else if(e.event==="window_begin"){if(e.window!==++window)throw Error("Window gap");layerCount=0;
    }else if(e.event==="demand"){
      if(e.layer!==layerCount++||e.window!==window||e.ids.length!==e.kind.length||e.ids.length!==e.rows*e.k)throw Error("Demand shape");
      const map=new Map(),gpu=new Map();for(let j=0;j<e.ids.length;j++){let id=e.ids[j];if(id<0)continue;if(id>=E)throw Error("Expert range");let i=e.layer*E+id,k=e.kind[j];if(k!==0&&k!==-1)unknownKinds++;const hit=k===0;map.set(i,(map.get(i)||0)+1);gpu.set(i,(gpu.get(i)||0)+(hit?1:0));if((observed[i]>=0)!==hit)classificationMismatch++;allCounts[i]++;if(window<=split)trainCounts[i]++;if(hit&&admitted.has(i))admitted.set(i,true);}
      const ids=[...map.keys()],counts=[...map.values()];
      // Count mixed execution kinds exactly for rows; a group is a hit only if all its rows use VRAM.
      record(actual,e,ids,counts,(i,j)=>gpu.get(i)===counts[j]);
      for(let j=0;j<ids.length;j++){let i=ids[j],g=gpu.get(i);if(g>0&&g<counts[j]){actual.hits+=g;actual.parts[window<=split?0:1].hits+=g;actual.perLayer[e.layer][1]+=g;}}
      record(replay,e,ids,counts,i=>observed[i]>=0);
      for(const p of policies){record(p.stats,e,ids,counts,i=>p.res[i]>=0);if(!p.static)for(let j=0;j<ids.length;j++){let i=ids[j];p.heat[i]+=p.groups?1:counts[j];if(p.last[i]!==window){p.prev[i]=p.last[i];p.last[i]=window;}if(p.res[i]>=0&&p.admitted.has(i))p.admitted.set(i,true);}}
      if(options.references!==false)demands.push({window,layer:e.layer,ids,counts,quota:quotaNow[e.layer],budget:quotaNow.reduce((sum,q,l)=>sum+q*bytes[l],0)});
    }else if(e.event==="window_end"){if(!e.ok||!e.complete_routes||layerCount!==L)throw Error("Incomplete window");complete++;
    }else if(e.event==="prompt_seed"){for(const p of policies)seed(p,e);const b=baselinePolicy();if(b&&Array.isArray(e.usage_after))seedCheckpoints.push({window,seq:e.seq,applied:e.applied,...usageError(b.heat,e.usage_after)});
    }else if(e.event==="usage_checkpoint"){const b=baselinePolicy();if(b)checkpoints.push({window,seq:e.seq,...usageError(b.heat,e.usage)});}
    else if(e.event==="adapt_round"){round=e.engine_round;for(const p of policies){if(p.pending.size)throw Error("Overlapping rounds not supported");let ranked=rank(p,e);if(p===baselinePolicy()){if(!e.planned){zeroMoveRounds++;if(ranked.length)zeroMoveCandidateRounds++;}roundChecks.push({window,engineRound:round,recorded:e.planned,ranked:ranked.length,noPlace:e.no_place??null});}let m=e.planned>0?ranked:[];if(e.planned>0)p.pending.set(round,m);for(const x of m)planStats(p.stats,e,x);for(let l=0;l<L;l++){const factor=f32(p.decays[l]);for(let i=l*E;i<(l+1)*E;i++)p.heat[i]*=factor;}}}
    else if(e.event==="moves"){
      const key=e.planned_round;
      if(e.phase==="planned"){actualPending.set(key,{moves:e.moves,evicted:false});for(const m of e.moves)planStats(actual,e,m);}
      if(e.phase==="evicted"){if(actualPending.has(key))actualPending.get(key).evicted=true;for(const p of policies)p.evictedPending.add(key);for(const m of e.moves){observed[m[1]]=-1;evict(actual,admitted,m[1]);}for(const p of policies)for(const m of p.pending.get(key)||[]){p.res[m[1]]=-1;evict(p.stats,p.admitted,m[1]);}}
      if(e.phase==="ready"||e.phase==="published_unsettled"){for(const m of e.moves)if(m[5]===1){observed[m[0]]=m[2];actual.ready++;actual.readyBytes+=m[3];actual.perLayer[Math.floor(m[0]/E)][6]+=m[3];admitted.set(m[0],false);}actualPending.delete(key);for(const p of policies){for(const m of p.pending.get(key)||[]){p.res[m[0]]=m[2];p.stats.ready++;p.stats.readyBytes+=bytes[Math.floor(m[0]/E)];p.stats.perLayer[Math.floor(m[0]/E)][6]+=bytes[Math.floor(m[0]/E)];p.admitted.set(m[0],false);}p.pending.delete(key);p.evictedPending.delete(key);}}
    }
  }
  if(complete!==end.complete_windows||unknownKinds)throw Error("Unsupported coverage/kinds");
  // Same fixed per-layer quota, learned on first half and evaluated only on second half.
  function staticProfile(name,counts,holdout){const s=stats();const rank=new Int32Array(N);for(let l=0;l<L;l++){let a=Array.from({length:E},(_,j)=>l*E+j);a.sort((i,j)=>counts[j]-counts[i]||i-j);a.forEach((i,j)=>rank[i]=j);}for(const d of demands)if(!holdout||d.window>split)record(s,d,d.ids,d.counts,i=>rank[i]<d.quota);return {name,...s};}
  // Hypothetical reallocation of the cache across layers. Greedy byte-density
  // ranking, without slot fragmentation, initial loads or resize-transfer costs.
  // The training profile is never scored on the windows used to build it.
  function staticGlobal(name,counts,holdout){
    const s=stats(),order=Array.from({length:N},(_,i)=>i);
    order.sort((a,b)=>counts[b]/bytes[Math.floor(b/E)]-counts[a]/bytes[Math.floor(a/E)]||a-b);
    const prefix=[0],rank=new Int32Array(N);
    for(let j=0;j<N;j++){const i=order[j];rank[i]=j;prefix.push(prefix[j]+bytes[Math.floor(i/E)]);}
    function fit(b){let lo=0,hi=N+1;while(lo+1<hi){let m=(lo+hi)>>1;if(prefix[m]<=b)lo=m;else hi=m;}return lo;}
    for(const d of demands)if(!holdout||d.window>split){const n=fit(d.budget);record(s,d,d.ids,d.counts,i=>rank[i]<n);}
    const budgets=demands.filter(d=>d.layer===0&&(!holdout||d.window>split)).map(d=>d.budget).sort((a,b)=>a-b);
    if(!budgets.length)return {name,...s};
    const median=budgets[Math.floor(budgets.length/2)],n=fit(median),allocation=Array(L).fill(0);
    for(let j=0;j<n;j++)allocation[Math.floor(order[j]/E)]++;
    return {name,...s,referenceBudget:median,allocation,allocationBytes:prefix[n]};
  }
  // Idealized per-layer group replay with future information and CPU bypass.
  // At each group boundary, retain the quota experts whose next use is earliest.
  // No prefetch of undemanded experts; no copy latency/limit. Row hits are not optimized.
  function oracle(){const s=stats(),next=new Int32Array(N).fill(2147483647),positions=demands.map(d=>new Int32Array(d.ids.length));for(let k=demands.length-1;k>=0;k--){let d=demands[k];for(let j=0;j<d.ids.length;j++){let i=d.ids[j];positions[k][j]=next[i];next[i]=k;}}const sets=Array.from({length:L},()=>new Set());for(let i=0;i<N;i++)if(initial.residency[i]>=0)sets[Math.floor(i/E)].add(i);for(let k=0;k<demands.length;k++){let d=demands[k],set=sets[d.layer];if(set.size>d.quota){set=new Set([...set].sort((a,b)=>next[a]-next[b]||a-b).slice(0,d.quota));sets[d.layer]=set;}record(s,d,d.ids,d.counts,i=>set.has(i));for(let j=0;j<d.ids.length;j++)next[d.ids[j]]=positions[k][j];const pool=new Set([...set,...d.ids]),keep=[...pool].sort((a,b)=>next[a]-next[b]||a-b).slice(0,d.quota);for(const i of keep)if(!set.has(i)){planStats(s,d,[i]);s.ready++;s.readyBytes+=bytes[d.layer];}sets[d.layer]=new Set(keep);}return {name:"future-group-bypass",...s};}
  const result={schema:3,partial,dynamic,recordedProtection,recordedSettings:{decay:start.adapt_decay??null,margin:start.promotion_margin??1.5,decayByLayer:start.adapt_decay_by_layer??[],marginByLayer:start.promotion_margin_by_layer??[]},perLayerFields:["rows","hits","groups","hitGroups","planned","plannedBytes","readyBytes","resizeBytes"],windows:complete,split,events:seq,geometry:{layers:L,experts:E,quotas,initialSlots:initial.slots,initialResidents:quotas.reduce((a,b)=>a+b),slotCounts:[...sizes],cacheBytes:[...capacities],slotChanges,quotaMismatch,protectedCount,minLogical,maxLogical,logicalOverSlots,quotaChanges,resizeDuringPending},audit:{classificationMismatch,snapshotCorrections,residencyCorrections,slotIdentityCorrections,reasons,unknownKinds,checkpoints,seedCheckpoints,roundChecks,zeroMoveRounds,zeroMoveCandidateRounds,actualPending:actualPending.size},policies:[{name:"observed",...actual},{name:"recorded-residency",...replay},...policies.map(p=>({name:p.name,decay:p.decay,margin:p.margin,decayByLayer:p.decays,marginByLayer:p.margins,...p.stats})),...(options.references===false?[]:[staticProfile("static-trained-first-half",trainCounts,true),staticProfile("static-hindsight",allCounts,false),staticGlobal("static-global-trained-first-half",trainCounts,true),staticGlobal("static-global-hindsight",allCounts,false),oracle()])]};
  return result;
}
const sweepPolicies = [
  {name:"decay-085",decay:.85,min:2,margin:1.5,cap:Infinity},
  {name:"slow-decay-095",decay:.95,min:2,margin:3,cap:Infinity},
  ...[.85,.90,.95,.98].flatMap(decay=>[2,4,6].map(margin=>({name:"d"+decay+"-m"+margin,decay,min:2,margin,cap:Infinity}))),
  ...[27,54,81].map(cap=>({name:"d095-m3-cap"+cap,decay:.95,min:2,margin:3,cap})),
  {name:"d095-m3-group",decay:.95,min:1,margin:3,cap:Infinity,groups:true},
];
const configPolicies = [
  ...[.85,.90,.95,.98,.99].map(decay=>({name:"config-d"+decay,decay,min:2,margin:1.5,cap:Infinity})),
  {name:"d0.98-m3",decay:.98,min:2,margin:3,cap:Infinity},
  {name:"d0.99-m2",decay:.99,min:2,margin:2,cap:Infinity},
  {name:"d0.99-m4",decay:.99,min:2,margin:4,cap:Infinity},
];
function recordedPolicy(start){return {name:"recorded-policy",decay:start.adapt_decay??.85,margin:start.promotion_margin??1.5,decayByLayer:start.adapt_decay_by_layer,marginByLayer:start.promotion_margin_by_layer,min:2,cap:Infinity};}
const validationPolicies = [.85,.95,.98,.99].flatMap(decay=>[1.5,3,4,6,8].map(margin=>({name:"d"+decay+"-m"+margin,decay,margin,min:2,cap:Infinity})));
// Select each layer using training data only, with an explicit hit-loss budget.
// The full combined profile must be replayed because the global cap couples layers.
function selectLayerPolicy(training, maxLossPP=.5){
  const base=training.policies.find(p=>p.name==="d0.98-m1.5");
  if(!base)throw Error("Missing training baseline");
  const candidates=training.policies.filter(p=>/^d[0-9.]+-m[0-9.]+$/.test(p.name));
  const choices=base.perLayer.map((b,l)=>{
    const floor=b[2]?b[3]/b[2]-maxLossPP/100:0;
    const eligible=candidates.filter(p=>{const a=p.perLayer[l];return a[2]&&a[3]/a[2]>=floor;});
    eligible.sort((p,q)=>p.perLayer[l][5]-q.perLayer[l][5]||q.perLayer[l][3]-p.perLayer[l][3]||p.name.localeCompare(q.name));
    return eligible[0]||base;
  });
  return {name:"trained-layer-loss-"+maxLossPP,decay:.98,margin:1.5,min:2,cap:Infinity,decayByLayer:choices.map(p=>p.decay),marginByLayer:choices.map(p=>p.margin),maxLossPP,trainingChoices:choices.map(p=>p.name)};
}
if (require.main === module) {
  const fs = require("node:fs"), zlib = require("node:zlib"), crypto = require("node:crypto");
  const args = process.argv.slice(2).filter(a=>!a.startsWith("--"));
  const path = args[0];
  if (!path) throw Error("Usage: node tools/expert-cache-sim.cjs TRACE.jsonl[.gz] [RESULT.json]");
  const input = fs.readFileSync(path);
  const raw = path.endsWith(".gz") ? zlib.gunzipSync(input) : input;
  const flags = process.argv.slice(2);
  const sensitivity = flags.includes("--sensitivity");
  const sweep = flags.includes("--sweep");
  const followup = flags.includes("--config-sweep");
  const events=raw.toString("utf8").trimEnd().split("\n").map(JSON.parse);
  const validation=flags.includes("--validation-sweep");
  const profileFlag=flags.find(a=>a.startsWith("--profile="));
  const profile=profileFlag?JSON.parse(fs.readFileSync(profileFlag.slice(10),"utf8")):null;
  const policies = validation ? [recordedPolicy(events[0]),...validationPolicies,...(profile?[profile]:[])] : profile ? [recordedPolicy(events[0]),profile] : followup ? configPolicies : sensitivity ? sweepPolicies.filter(p=>["decay-085","slow-decay-095","d095-m3-cap54","d0.98-m4","d0.95-m6"].includes(p.name)) : sweep ? sweepPolicies : flags.includes("--reference-only") ? [] : undefined;
  const result = simulate(events, {dynamic: !flags.includes("--fixed"), recordedProtection: !sensitivity && !flags.includes("--ignore-protection"), policies, allowPartial:flags.includes("--allow-partial"), references: !sweep && !sensitivity && !followup && !validation && !profile});
  const selectFlag=flags.find(a=>a.startsWith("--select-profile="));
  if(selectFlag){if(!validation)throw Error("--select-profile requires --validation-sweep");fs.writeFileSync(selectFlag.slice(17),JSON.stringify(selectLayerPolicy(result),null,2)+"\n");}
  result.traceSha256 = crypto.createHash("sha256").update(raw).digest("hex");
  const json = JSON.stringify(result, null, 2) + "\n";
  if (args[1]) fs.writeFileSync(args[1], json); else process.stdout.write(json);
}
module.exports = {simulate, sweepPolicies, configPolicies, validationPolicies, recordedPolicy, selectLayerPolicy};
