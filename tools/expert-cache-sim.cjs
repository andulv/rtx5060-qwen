// Offline fixed-route research simulator, schema 1.
function simulate(events) {
  const start=events[0], end=events.at(-1);
  if(start.event!=="start"||start.schema!==1||end.event!=="end"||end.open_window) throw Error("Incomplete or unsupported trace");
  const L=start.layers,E=start.experts_per_layer,N=L*E,bytes=start.layer_bytes;
  if(start.across_layers) throw Error("Cross-layer swaps not supported");
  const initial=events.find(e=>e.event==="state"&&e.residency);
  const quotas=Array(L).fill(0), observed=Int32Array.from(initial.residency), snapshot=Int32Array.from(observed);
  for(let i=0;i<N;i++)if(observed[i]>=0){quotas[Math.floor(i/E)]++;if(start.slot_bytes[observed[i]]<bytes[Math.floor(i/E)])throw Error("Invalid initial slot");}
  const policies=[
    {name:"initial-static",static:true},
    {name:"decay-085",decay:.85,min:2,margin:1.5,cap:Infinity},
    {name:"hysteresis-3",decay:.85,min:2,margin:3,cap:Infinity},
    {name:"cap-27",decay:.85,min:2,margin:1.5,cap:27},
    {name:"slow-decay-095",decay:.95,min:2,margin:3,cap:Infinity},
    {name:"two-window",decay:.85,min:2,margin:1.5,cap:Infinity,repeat:true},
    {name:"group-cost",decay:.85,min:1,margin:1.5,cap:Infinity,groups:true}
  ];
  function stats(){return {rows:0,hits:0,groups:0,hitGroups:0,planned:0,plannedBytes:0,ready:0,readyBytes:0,evicted:0,unusedEvictions:0,perLayer:Array.from({length:L},()=>[0,0,0,0]),parts:[{rows:0,hits:0,groups:0,hitGroups:0,planned:0,plannedBytes:0},{rows:0,hits:0,groups:0,hitGroups:0,planned:0,plannedBytes:0}]};}
  const actual=stats(),replay=stats(), split=Math.floor(end.complete_windows/2);
  for(const p of policies){p.res=Int32Array.from(observed);p.heat=new Float64Array(N);for(const [i,v] of start.usage)p.heat[i]=v;p.last=new Int32Array(N).fill(-2);p.prev=new Int32Array(N).fill(-3);p.stats=stats();p.pending=new Map();p.admitted=new Map();}
  const allCounts=new Uint32Array(N),trainCounts=new Uint32Array(N);
  const demands=[];const sizes=new Set(),capacities=new Set(),reasons={},checkpoints=[];
  let seq=0,window=0,layerCount=0,complete=0,protectedCount=0,protectedNow=new Set(),quotaMismatch=0,slotChanges=0,snapshotCorrections=0,classificationMismatch=0,unknownKinds=0;
  const admitted=new Map(), actualPending=new Map();
  function record(s,e,ids,counts,hit){const part=s.parts[e.window<=split?0:1],lay=s.perLayer[e.layer];for(let j=0;j<ids.length;j++){let c=counts[j],h=hit(ids[j],j);s.rows+=c;s.groups++;part.rows+=c;part.groups++;lay[0]+=c;lay[2]++;if(h){s.hits+=c;s.hitGroups++;part.hits+=c;part.hitGroups++;lay[1]+=c;lay[3]++;}}}
  function planStats(s,e,m){const b=bytes[Math.floor(m[0]/E)],part=s.parts[e.window<=split?0:1];s.planned++;s.plannedBytes+=b;part.planned++;part.plannedBytes+=b;}
  function evict(s,active,i){s.evicted++;if(active.has(i)&&!active.get(i))s.unusedEvictions++;active.delete(i);}
  function seed(p,e){if(!e.applied||p.static)return;const h=p.heat;for(let i=0;i<N;i++)h[i]*=.3;const top=e.hist.filter(([i,c])=>c>0&&p.res[i]<0&&!protectedNow.has(i)).sort((a,b)=>b[1]-a[1]||a[0]-b[0]).slice(0,32);const allow=new Set(top.map(x=>x[0]));for(const [i,c] of e.hist)if(p.res[i]>=0||protectedNow.has(i)||allow.has(i))h[i]+=64/e.tokens*c;}
  function rank(p,e){if(p.static)return [];const swaps=[],h=p.heat;for(let l=0;l<L;l++){const c=[],v=[];for(let i=l*E;i<(l+1)*E;i++){if(protectedNow.has(i))continue;if(p.res[i]>=0)v.push(i);else if(h[i]>=p.min&&(!p.repeat||p.last[i]>=e.window-3&&p.prev[i]>=e.window-6))c.push(i);}if(!c.length||!v.length)continue;c.sort((a,b)=>h[b]-h[a]||a-b);v.sort((a,b)=>h[a]-h[b]||a-b);for(let j=0;j<Math.min(c.length,v.length);j++){let gain=h[c[j]]-h[v[j]];if(gain<p.margin)break;swaps.push([c[j],v[j],p.res[v[j]],gain*(p.groups?1/bytes[l]:1)]);}}
    swaps.sort((a,b)=>b[3]-a[3]||a[0]-b[0]);return swaps.slice(0,Math.min(e.cap,p.cap));}
  let round=-1;
  for(const e of events){
    if(e.seq!==++seq)throw Error("Sequence gap at "+seq);
    if(e.event==="state"){
      if(e.residency)snapshot.set(e.residency);else for(const [i,v] of e.delta)snapshot[i]=v;
      for(let i=0;i<N;i++)if(observed[i]!==snapshot[i]){snapshotCorrections++;observed[i]=snapshot[i];}
      sizes.add(e.slots);capacities.add(e.cache_bytes);reasons[e.reason]=(reasons[e.reason]||0)+1;
      protectedNow=new Set(e.protected);protectedCount=Math.max(protectedCount,protectedNow.size);
      if(e.stage===0){const q=Array(L).fill(0);for(let i=0;i<N;i++)if(observed[i]>=0)q[Math.floor(i/E)]++;if(q.some((v,l)=>v!==quotas[l]))quotaMismatch++;}
      if(e.slots!==initial.slots)slotChanges++;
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
      demands.push({window,layer:e.layer,ids,counts});
    }else if(e.event==="window_end"){if(!e.ok||!e.complete_routes||layerCount!==L)throw Error("Incomplete window");complete++;
    }else if(e.event==="prompt_seed"){for(const p of policies)seed(p,e);
    }else if(e.event==="usage_checkpoint"){let h=policies[1].heat,err=0,sum=0,ref=new Float64Array(N);for(const [i,v] of e.usage)ref[i]=v;for(let i=0;i<N;i++){err+=Math.abs(h[i]-ref[i]);sum+=Math.abs(ref[i]);}checkpoints.push({window,relativeL1:err/(sum||1)});}
    else if(e.event==="adapt_round"){round=e.engine_round;for(const p of policies){if(p.pending.size)throw Error("Overlapping rounds not supported");let m=rank(p,e);p.pending.set(round,m);for(const x of m)planStats(p.stats,e,x);for(let i=0;i<N;i++)p.heat[i]*=p.decay||1;}}
    else if(e.event==="moves"){
      const key=e.planned_round;
      if(e.phase==="planned"){actualPending.set(key,e.moves);for(const m of e.moves)planStats(actual,e,m);}
      if(e.phase==="evicted"){for(const m of e.moves){observed[m[1]]=-1;evict(actual,admitted,m[1]);}for(const p of policies)for(const m of p.pending.get(key)||[]){p.res[m[1]]=-1;evict(p.stats,p.admitted,m[1]);}}
      if(e.phase==="ready"||e.phase==="published_unsettled"){for(const m of e.moves)if(m[5]===1){observed[m[0]]=m[2];actual.ready++;actual.readyBytes+=m[3];admitted.set(m[0],false);}actualPending.delete(key);for(const p of policies){for(const m of p.pending.get(key)||[]){p.res[m[0]]=m[2];p.stats.ready++;p.stats.readyBytes+=bytes[Math.floor(m[0]/E)];p.admitted.set(m[0],false);}p.pending.delete(key);}}
    }
  }
  if(complete!==end.complete_windows||unknownKinds)throw Error("Unsupported coverage/kinds");
  // Same fixed per-layer quota, learned on first half and evaluated only on second half.
  function staticProfile(name,counts,holdout){const s=stats(),res=new Uint8Array(N);for(let l=0;l<L;l++){let a=Array.from({length:E},(_,j)=>l*E+j);a.sort((i,j)=>counts[j]-counts[i]||i-j);for(const i of a.slice(0,quotas[l]))res[i]=1;}for(const d of demands)if(!holdout||d.window>split)record(s,d,d.ids,d.counts,i=>res[i]);return {name,...s};}
  // Idealized per-layer group replay with future information and CPU bypass.
  // At each group boundary, retain the quota experts whose next use is earliest.
  // No prefetch of undemanded experts; no copy latency/limit. Row hits are not optimized.
  function oracle(){const s=stats(),next=new Int32Array(N).fill(2147483647),positions=demands.map(d=>new Int32Array(d.ids.length));for(let k=demands.length-1;k>=0;k--){let d=demands[k];for(let j=0;j<d.ids.length;j++){let i=d.ids[j];positions[k][j]=next[i];next[i]=k;}}const sets=Array.from({length:L},()=>new Set());for(let i=0;i<N;i++)if(initial.residency[i]>=0)sets[Math.floor(i/E)].add(i);for(let k=0;k<demands.length;k++){let d=demands[k],set=sets[d.layer];record(s,d,d.ids,d.counts,i=>set.has(i));for(let j=0;j<d.ids.length;j++)next[d.ids[j]]=positions[k][j];const pool=new Set([...set,...d.ids]),keep=[...pool].sort((a,b)=>next[a]-next[b]||a-b).slice(0,quotas[d.layer]);for(const i of keep)if(!set.has(i)){planStats(s,d,[i]);s.ready++;s.readyBytes+=bytes[d.layer];}sets[d.layer]=new Set(keep);}return {name:"future-group-bypass",...s};}
  const result={schema:1,windows:complete,split,events:seq,geometry:{layers:L,experts:E,quotas,initialSlots:initial.slots,initialResidents:quotas.reduce((a,b)=>a+b),slotCounts:[...sizes],cacheBytes:[...capacities],slotChanges,quotaMismatch,protectedCount},audit:{classificationMismatch,snapshotCorrections,reasons,unknownKinds,checkpoints,actualPending:actualPending.size},policies:[{name:"observed",...actual},{name:"recorded-residency",...replay},...policies.map(p=>({name:p.name,...p.stats})),staticProfile("static-trained-first-half",trainCounts,true),staticProfile("static-hindsight",allCounts,false),oracle()]};
  return result;
}
if (require.main === module) {
  const fs = require("node:fs"), zlib = require("node:zlib"), crypto = require("node:crypto");
  const path = process.argv[2];
  if (!path) throw Error("Usage: node tools/expert-cache-sim.cjs TRACE.jsonl[.gz] [RESULT.json]");
  const input = fs.readFileSync(path);
  const raw = path.endsWith(".gz") ? zlib.gunzipSync(input) : input;
  const result = simulate(raw.toString("utf8").trimEnd().split("\n").map(JSON.parse));
  result.traceSha256 = crypto.createHash("sha256").update(raw).digest("hex");
  const json = JSON.stringify(result, null, 2) + "\n";
  if (process.argv[3]) fs.writeFileSync(process.argv[3], json); else process.stdout.write(json);
}
module.exports = {simulate};
