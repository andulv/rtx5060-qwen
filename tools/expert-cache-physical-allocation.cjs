"use strict";
// Compare ideal cache allocations under recorded physical slot capacities.
function run(events, intervals=[1,8,32,128]) {
    const st=events[0], L=st.layers, E=st.experts_per_layer, N=L*E;
    const bytes=st.layer_bytes, caps=st.slot_bytes;
    if(st.event!=="start" || !Number.isSafeInteger(N) || N<=0 ||
       bytes.length!==L || !bytes.every(b=>Number.isSafeInteger(b)&&b>0) ||
       !Array.isArray(caps)||!caps.length||!caps.every(b=>Number.isSafeInteger(b)&&b>0))
        throw Error("invalid trace geometry or slot capacities");
    if(!intervals.length||intervals.some(x=>!Number.isSafeInteger(x)||x<1)) throw Error("bad interval");
    const aligned=bytes.map(b=>Math.ceil(b/256)*256);
    const classes=[...new Set(caps)].sort((a,b)=>a-b), ci=new Map(classes.map((b,i)=>[b,i]));
    const classOfSlot=caps.map(b=>ci.get(b)), classOfLayer=aligned.map(b=>ci.get(b)??-1);
    const heat=new Float64Array(N), res=new Int32Array(N).fill(-1);
    const ids=Array.from({length:N},(_,i)=>i), layer=ids.map(i=>Math.floor(i/E));
    const quota=new Int32Array(L), counts=new Int32Array(classes.length);
    const policies=intervals.flatMap(interval=>["fixed","equal-size","best-fit","free-bytes"].map(mode=>({
        mode,interval,cache:new Uint8Array(N),hits:0,groupHits:0,loads:0,loadBytes:0,
        allocation:new Float64Array(L),usedSum:0,unusedSum:0,residentSum:0,replans:0,crossLayerGrowthBytes:0
    })));
    for(const [i,v] of st.usage)heat[i]=v;
    let initialized=false,budget=0,shape="",dirty=true,windows=0,rows=0,groups=0,
        actual=0,actualGroups=0,capacitySum=0,observedUsedSum=0,slotCountSum=0,states=0;
    const activeSlots=new Set();
    function updateState(e) {
        if(e.residency) {
            if(e.residency.length!==N)throw Error("bad residency length");
            res.set(e.residency);
        } else {
            if(!initialized)throw Error("missing initial residency");
            for(const [i,v] of e.delta) {
                if(!Number.isInteger(i)||i<0||i>=N)throw Error("bad delta index");
                res[i]=v;
            }
        }
        const live=e.slots;
        if(!Number.isInteger(live)||live<0||live>caps.length)throw Error("bad live slot count");
        quota.fill(0);counts.fill(0);activeSlots.clear();budget=0;
        for(let i=0;i<N;i++)if(res[i]>=0) {
            const s=res[i],l=layer[i];
            if(s>=live||activeSlots.has(s)||caps[s]<bytes[l])throw Error("invalid physical residency: pair "+i+", slot "+s);
            activeSlots.add(s);quota[l]++;counts[classOfSlot[s]]++;budget+=caps[s];
        }
        if(!initialized) {
            for(const p of policies)for(let i=0;i<N;i++)p.cache[i]=+(res[i]>=0);
            initialized=true;
        }
        const next=quota.join(",")+"|"+counts.join(",");
        if(next!==shape)dirty=true;
        shape=next;states++;
    }
    // Prefer residents on exact heat ties, then ascending pair ID.
    function visit(order,score,p,fn) {
        for(let i=0;i<order.length;) {
            let j=i+1;const v=score(order[i]);
            while(j<order.length&&score(order[j])===v)j++;
            for(let k=i;k<j;k++)if(p.cache[order[k]])fn(order[k]);
            for(let k=i;k<j;k++)if(!p.cache[order[k]])fn(order[k]);
            i=j;
        }
    }
    function allocate(p,byHeat,byDensity) {
        const target=new Uint8Array(N), left=Int32Array.from(counts), layerLeft=Int32Array.from(quota);
        let room=budget;
        const put=i=>{
            const l=layer[i], b=bytes[l];
            if(p.mode==="fixed") {
                if(layerLeft[l]<=0)return;
                layerLeft[l]--;
            } else if(p.mode==="equal-size") {
                const c=classOfLayer[l];
                if(c<0||left[c]<=0)return;
                left[c]--;
            } else if(p.mode==="best-fit") {
                let c=0;
                while(c<classes.length&&(classes[c]<b||left[c]<=0))c++;
                if(c===classes.length)return;
                left[c]--;
            } else {
                if(aligned[l]>room)return;
                room-=aligned[l];
            }
            target[i]=1;
        };
        if(p.mode==="free-bytes")visit(byDensity,i=>heat[i]/aligned[layer[i]],p,put);
        else visit(byHeat,i=>heat[i],p,put);
        const old=new Int32Array(L),next=new Int32Array(L);
        for(let i=0;i<N;i++) {
            if(p.cache[i])old[layer[i]]++;
            if(!target[i])continue;
            next[layer[i]]++;
            if(!p.cache[i]){p.loads++;p.loadBytes+=bytes[layer[i]];}
        }
        for(let l=0;l<L;l++)p.crossLayerGrowthBytes+=Math.max(0,next[l]-old[l])*bytes[l];
        p.cache=target;p.replans++;
    }
    for(const e of events) {
        if(e.event==="state")updateState(e);
        else if(e.event==="window_begin") {
            if(!initialized)throw Error("window before initial state");
            windows++;
            const due=policies.filter(p=>dirty||(windows-1)%p.interval===0);
            if(due.length) {
                const byHeat=ids.slice().sort((a,b)=>heat[b]-heat[a]||a-b);
                const byDensity=ids.slice().sort((a,b)=>heat[b]/aligned[layer[b]]-heat[a]/aligned[layer[a]]||a-b);
                for(const p of due)allocate(p,byHeat,byDensity);
            }
            dirty=false;
            capacitySum+=budget;slotCountSum+=activeSlots.size;
            for(let l=0;l<L;l++)observedUsedSum+=quota[l]*bytes[l];
            for(const p of policies) {
                let used=0,n=0;
                for(let i=0;i<N;i++)if(p.cache[i]) {
                    const l=layer[i];p.allocation[l]++;used+=bytes[l];n++;
                }
                if(used>budget)throw Error("policy exceeds physical budget: "+p.mode);
                p.usedSum+=used;p.unusedSum+=budget-used;p.residentSum+=n;
            }
        } else if(e.event==="demand") {
            const seen=new Map();
            for(let j=0;j<e.ids.length;j++) {
                const ex=e.ids[j];
                if(ex<0)continue;
                if(!Number.isInteger(ex)||ex>=E||e.layer<0||e.layer>=L)throw Error("bad demand ID");
                const i=e.layer*E+ex;rows++;if(e.kind[j]===0)actual++;
                seen.set(i,(seen.get(i)??true)&&e.kind[j]===0);
                for(const p of policies)p.hits+=p.cache[i];
                heat[i]++;
            }
            groups+=seen.size;
            for(const [i,hit] of seen) {
                actualGroups+=Number(hit);
                for(const p of policies)p.groupHits+=p.cache[i];
            }
        } else if(e.event==="adapt_round") {
            for(let i=0;i<N;i++)heat[i]*=.98;
        }
    }
    if(!windows||!rows||!groups)throw Error("no demand windows");
    return {windows,rows,groups,states,layerBytes:bytes,slotCapacityClasses:classes,
        observed:{rowHit:actual/rows,groupHit:actualGroups/groups,
            meanOccupiedSlots:slotCountSum/windows,meanSlotCapacityBytes:capacitySum/windows,
            meanBlobBytes:observedUsedSum/windows},
        policies:policies.map(p=>({mode:p.mode,interval:p.interval,replans:p.replans,
            rowHit:p.hits/rows,groupHit:p.groupHits/groups,loads:p.loads,loadBytes:p.loadBytes,
            crossLayerGrowthBytes:p.crossLayerGrowthBytes,meanResident:p.residentSum/windows,
            meanBlobBytes:p.usedSum/windows,meanUnusedCapacityBytes:p.unusedSum/windows,
            meanAllocation:Array.from(p.allocation,x=>x/windows)})),
        limitations:[
            "Ideal instantaneous placement; no swap cap, RAM spare limits, DMA latency, protection or prompt seeds",
            "Uses physical capacities of observed occupied slots, not every live slot; observed transient holes constrain all policies",
            "Shape changes force every policy to replan, irrespective of interval",
            "Equal-size uses 256-byte-aligned exact classes; best-fit may rearrange retained experts for free",
            "Best-fit is heat-ranked assignment to smallest compatible slot, not the runtime one-for-one gain-per-byte heuristic",
            "Free-bytes uses aligned blob sizes and greedy heat density, not exact knapsack",
            "Load bytes count newly resident experts only, not relocations, D2H, or demand copies"
        ]};
}

function selfTest() {
    const st={event:"start",layers:2,experts_per_layer:3,layer_bytes:[256,512],
        slot_bytes:[256,512],usage:[[0,1],[1,10],[2,9],[3,2],[4,0],[5,0]]};
    const events=[st,{event:"state",slots:2,residency:[0,-1,-1,1,-1,-1]},
        {event:"window_begin"},{event:"demand",layer:0,ids:[1,2],kind:[-1,-1]},
        {event:"demand",layer:1,ids:[0],kind:[0]}];
    const result=run(events,[32]),p=Object.fromEntries(result.policies.map(x=>[x.mode,x]));
    if(p.fixed.rowHit!==2/3||p["equal-size"].rowHit!==2/3||p["best-fit"].rowHit!==2/3||
       p["best-fit"].meanAllocation[0]!==2||p["best-fit"].meanUnusedCapacityBytes!==256||
       p["free-bytes"].meanResident!==3||p["free-bytes"].rowHit!==2/3)
        throw Error("basic allocation parity failed: "+JSON.stringify(p));
    const ev2=[...events,{event:"state",slots:1,delta:[[3,-1]]},{event:"window_begin"},
        {event:"demand",layer:0,ids:[1],kind:[-1]}];
    const r2=run(ev2,[128]);
    if(r2.policies.some(x=>x.replans!==2)||r2.observed.meanSlotCapacityBytes!==512)
        throw Error("resize did not force replan");
    let caught=false;
    try{run([st,{event:"state",slots:2,residency:[0,0,-1,1,-1,-1]},...events.slice(2)],[1]);}
    catch(e){caught=/invalid physical residency/.test(e.message);}
    if(!caught)throw Error("duplicate slot accepted");
    return "3 synthetic tests passed";
}
module.exports={run,selfTest};
if(require.main===module){
    if(process.argv[2]==="--self-test"){console.log(selfTest());process.exit(0);}
    const fs=require("node:fs"),z=require("node:zlib");
    if(!process.argv[2]||!process.argv[3])throw Error("usage: node expert-cache-physical-allocation.cjs trace.jsonl.gz result.json");
    const raw=z.gunzipSync(fs.readFileSync(process.argv[2]));
    const events=raw.toString().trimEnd().split("\n").map(JSON.parse);
    fs.writeFileSync(process.argv[3],JSON.stringify(run(events),null,2)+"\n");
}
