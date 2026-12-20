"use strict";
// Causal bounded slot-ranking experiment for Basalt v0.7.3.
function rankSwaps(p, sizes, caps, E, reserved, cap) {
    const h=p.heat,r=p.res,f=Math.fround,L=i=>Math.floor(i/E),B=i=>sizes[L(i)];
    const local=p.mode==="layer",equal=p.mode==="equal-size";
    const candidates=new Map(),victims=new Map();
    function add(m,k,i){if(!m.has(k))m.set(k,[]);m.get(k).push(i);}
    for(let i=0;i<r.length;i++){
        if(reserved.has(i))continue;
        if(r[i]>=0){
            if(caps[r[i]]<B(i))throw Error("incompatible resident");
            add(victims,local?L(i):equal?B(i):caps[r[i]],i);
        }else if(h[i]>=2)add(candidates,local?L(i):B(i),i);
    }
    for(const a of candidates.values())a.sort((i,j)=>h[j]-h[i]||i-j);
    for(const a of victims.values())a.sort((i,j)=>h[i]-h[j]||(local?i-j:j-i));
    const make=(i,j)=>{const gain=f(h[i]-h[j]),waste=caps[r[j]]-B(i);
        if(gain<=0||h[i]<f(h[j]+f(p.margin))||waste<0)return null;
        return {in:i,out:j,slot:r[j],gain,waste,score:gain/(local?1:B(i)+(equal?0:(p.penalty??0)*waste))};
    };
    const result=[];
    if(local||equal){
        for(const [k,c] of candidates){
            const v=victims.get(k)||[];
            for(let n=0;n<Math.min(c.length,v.length,cap);n++){
                const m=make(c[n],v[n]);if(!m)break;result.push(m);
            }
        }
        return result.sort((a,b)=>b.score-a.score||a.in-b.in||a.out-b.out).slice(0,cap);
    }
    const cs=[...candidates].map(([bytes,ids])=>({bytes,ids,n:0}));
    const vs=[...victims].map(([bytes,ids])=>({bytes,ids,n:0}));
    const cmp=(a,b)=>b.score-a.score||a.waste-b.waste||a.in-b.in||L(a.out)-L(b.out)||(b.out%E)-(a.out%E);
    while(result.length<cap){
        let best=null,bc,bv;
        for(const c of cs)for(const v of vs){
            if(c.n===c.ids.length||v.n===v.ids.length||c.bytes>v.bytes)continue;
            const m=make(c.ids[c.n],v.ids[v.n]);if(m&&(!best||cmp(m,best)<0)){best=m;bc=c;bv=v;}
        }
        if(!best)break;result.push(best);bc.n++;bv.n++;
    }
    return result;
}

function defaultPolicies(st){
    return [
        {name:"upstream-default",mode:"layer",decay:st.adapt_decay??.85,margin:st.promotion_margin??1.5},
        {name:"layer-margin4",mode:"layer",decay:.98,margin:4},
        {name:"equal-size",mode:"equal-size",decay:.98,margin:4},
        ...[0,1,2,4].map(penalty=>({name:penalty===0?"best-fit":"best-fit-waste"+penalty,mode:"best-fit",decay:.98,margin:4,penalty}))
    ];
}

function simulate(events, options={}){
    const it=events[Symbol.iterator](),st=it.next().value;
    if(!st||st.event!=="start"||st.schema!==1||st.across_layers)throw Error("expected single-card schema 1 trace");
    const L=st.layers,E=st.experts_per_layer,N=L*E,sizes=st.layer_bytes,caps=st.slot_bytes;
    if(!Number.isSafeInteger(N)||N<=0||sizes.length!==L||!caps.length||
       [...sizes,...caps].some(x=>!Number.isSafeInteger(x)||x<=0))throw Error("invalid geometry");
    const layer=i=>Math.floor(i/E),B=i=>sizes[layer(i)],f=Math.fround;
    const heat=new Float32Array(N);
    for(const [i,v] of st.usage||[])heat[i]=v;
    const obs=new Int32Array(N).fill(-1);
    const stats=()=>({hits:0,groupHits:0,swaps:0,crossSizeSwaps:0,crossLayerSwaps:0,
        loadBytes:0,evictedBlobBytes:0,resizeIn:0,resizeOut:0,resizeBytes:0,groupMissBytes:0,
        capacitySum:0,usedSum:0,residentSum:0,peakUnusedBytes:0,unusedEvictions:0,loadedEvictions:0,
        perLayer:Array.from({length:L},()=>({rows:0,hits:0,groups:0,groupHits:0,loads:0,loadBytes:0})),checkpoints:[]});
    const actual=stats(),ps=(options.policies||defaultPolicies(st)).map(cfg=>{
        if(!["layer","equal-size","best-fit"].includes(cfg.mode)||!Number.isFinite(cfg.decay)||cfg.decay<0||cfg.decay>1||
            !Number.isFinite(cfg.margin)||cfg.margin<0||!Number.isFinite(cfg.penalty??0)||(cfg.penalty??0)<0)
            throw Error("invalid policy "+cfg.name);
        return {...cfg,heat:Float32Array.from(heat),res:new Int32Array(N).fill(-1),slots:new Int32Array(caps.length).fill(-1),
            admitted:new Map(),s:stats()};
    });
    let initialized=false,live=0,reserved=new Set(),seq=st.seq,window=0,complete=0,open=false,
        layerCount=0,rows=0,groups=0,rounds=0,states=0,ready=0,readyBytes=0,footer=null;
    function remove(p,i,slot){
        if(p.admitted.has(i)){p.s.loadedEvictions++;if(!p.admitted.get(i))p.s.unusedEvictions++;p.admitted.delete(i);}
        p.res[i]=-1;p.slots[slot]=-1;
    }
    function place(p,i,slot){
        if(p.res[i]>=0||p.slots[slot]>=0||B(i)>caps[slot]||slot>=live)throw Error("invalid placement");
        p.res[i]=slot;p.slots[slot]=i;
    }
    function state(e){
        if(e.residency){if(e.residency.length!==N)throw Error("bad residency");obs.set(e.residency);}
        else{if(!initialized)throw Error("no initial state");for(const [i,v] of e.delta||[]){if(i<0||i>=N||!Number.isInteger(i))throw Error("bad delta");obs[i]=v;}}
        if(!Number.isInteger(e.slots)||e.slots<0||e.slots>caps.length)throw Error("bad slot count");
        live=e.slots;reserved=new Set(e.protected||[]);
        const occupants=new Int32Array(live).fill(-1);
        for(let i=0;i<N;i++)if(obs[i]>=0){
            const s=obs[i];if(s>=live||occupants[s]>=0||B(i)>caps[s])throw Error("bad observed slot");
            occupants[s]=i;
        }
        for(const p of ps){
            if(!initialized){for(let s=0;s<live;s++)if(occupants[s]>=0)place(p,occupants[s],s);continue;}
            for(let s=live;s<caps.length;s++)if(p.slots[s]>=0){remove(p,p.slots[s],s);p.s.resizeOut++;}
            // Restore only when the trace shows an occupied live slot. Use its layer or size, not its expert ID.
            for(let s=0;s<live;s++){
                const a=occupants[s];if(a<0||p.slots[s]>=0)continue;
                let best=-1;
                for(let i=0;i<N;i++){
                    if(p.res[i]>=0||reserved.has(i)||B(i)>caps[s])continue;
                    if(p.mode==="layer"?layer(i)!==layer(a):B(i)!==B(a))continue;
                    if(best<0||p.heat[i]>p.heat[best])best=i;
                }
                if(best>=0){place(p,best,s);p.s.resizeIn++;p.s.resizeBytes+=B(best);}
            }
        }
        initialized=true;states++;
    }
    function seed(p,e){
        if(!e.applied||e.tokens<=0)return;
        const top=e.hist.filter(([i,c])=>c>0&&p.res[i]<0&&!reserved.has(i)).sort((a,b)=>b[1]-a[1]||a[0]-b[0]).slice(0,32);
        const selected=new Set(top.map(x=>x[0])),scale=f(64/e.tokens);
        for(let i=0;i<N;i++)p.heat[i]=f(p.heat[i]*f(.3));
        for(const [i,c] of e.hist)if(p.res[i]>=0||reserved.has(i)||selected.has(i))p.heat[i]=f(p.heat[i]+f(scale*f(c)));
    }
    function sample(s,res){
        let capacity=0,used=0,n=0;
        for(let i=0;i<N;i++)if(res[i]>=0){capacity+=caps[res[i]];used+=B(i);n++;}
        s.capacitySum+=capacity;s.usedSum+=used;s.residentSum+=n;s.peakUnusedBytes=Math.max(s.peakUnusedBytes,capacity-used);
    }
    function record(s,l,i,n,h){
        const a=s.perLayer[l];a.rows+=n;a.groups++;a.hits+=h;s.hits+=h;
        if(h===n){a.groupHits++;s.groupHits++;}else s.groupMissBytes+=B(i);
    }
    for(let item=it.next();!item.done;item=it.next()){
        const e=item.value;if(footer||e.seq!==++seq)throw Error("invalid event sequence");
        switch(e.event){
            case "state":state(e);break;
            case "window_begin":
                if(!initialized||open||e.window!==window+1)throw Error("bad window begin");
                open=true;window++;layerCount=0;sample(actual,obs);for(const p of ps)sample(p.s,p.res);break;
            case "demand":{
                if(!open||e.window!==window||e.layer!==layerCount++||e.ids.length!==e.kind.length||e.ids.length!==e.rows*e.k)throw Error("bad demand shape");
                const counts=new Map(),gpu=new Map();
                for(let j=0;j<e.ids.length;j++){
                    const id=e.ids[j];if(id<0)continue;
                    if(!Number.isInteger(id)||id>=E||(e.kind[j]!==0&&e.kind[j]!==-1))throw Error("bad demand");
                    const i=e.layer*E+id;counts.set(i,(counts.get(i)||0)+1);gpu.set(i,(gpu.get(i)||0)+Number(e.kind[j]===0));
                }
                for(const [i,n] of counts){
                    rows+=n;groups++;record(actual,e.layer,i,n,gpu.get(i));
                    for(const p of ps){
                        const hit=p.res[i]>=0;record(p.s,e.layer,i,n,hit?n:0);p.heat[i]+=n;
                        if(hit&&p.admitted.has(i))p.admitted.set(i,true);
                    }
                }break;
            }
            case "window_end":
                if(!open||e.window!==window||!e.ok||!e.complete_routes||layerCount!==L)throw Error("incomplete window");
                open=false;complete++;break;
            case "prompt_seed":for(const p of ps)seed(p,e);break;
            case "usage_checkpoint":{
                const ref=new Float32Array(N);for(const [i,v] of e.usage)ref[i]=v;
                for(const p of ps){let err=0,sum=0;for(let i=0;i<N;i++){err+=Math.abs(p.heat[i]-ref[i]);sum+=Math.abs(ref[i]);}
                    p.s.checkpoints.push({window,relativeL1:err/(sum||1)});}
                break;
            }
            case "adapt_round":
                if(!initialized||!Number.isSafeInteger(e.cap)||e.cap<0)throw Error("invalid round");
                rounds++;
                for(const p of ps){
                    // Do not gate the counterfactual on the observed planned-move count.
                    for(const m of rankSwaps(p,sizes,caps,E,reserved,e.cap)){
                        const b=B(m.in),out=B(m.out),s=p.s;
                        remove(p,m.out,m.slot);place(p,m.in,m.slot);p.admitted.set(m.in,false);
                        s.swaps++;s.loadBytes+=b;s.evictedBlobBytes+=out;s.crossSizeSwaps+=Number(b!==out);
                        s.crossLayerSwaps+=Number(layer(m.in)!==layer(m.out));
                        s.perLayer[layer(m.in)].loads++;s.perLayer[layer(m.in)].loadBytes+=b;
                    }
                    const d=f(p.decay);for(let i=0;i<N;i++)p.heat[i]=f(p.heat[i]*d);
                }break;
            case "moves":
                if(e.phase==="planned"){
                    actual.swaps+=e.moves.length;
                    for(const m of e.moves){actual.loadBytes+=m[3];actual.crossSizeSwaps+=Number(B(m[0])!==B(m[1]));actual.crossLayerSwaps+=Number(layer(m[0])!==layer(m[1]));}
                }else if(e.phase==="ready"||e.phase==="published_unsettled")
                    for(const m of e.moves)if(m[5]===1){ready++;readyBytes+=m[3];}
                break;
            case "end":footer=e;break;
        }
    }
    if(open||!footer||footer.open_window||complete!==footer.complete_windows||!rows)throw Error("expected complete trace");
    function summary(s){
        const {capacitySum,usedSum,residentSum,...rest}=s;
        return {...rest,rowHit:s.hits/rows,groupHit:s.groupHits/groups,meanResident:residentSum/window,
            meanSlotCapacityBytes:capacitySum/window,meanBlobBytes:usedSum/window,meanUnusedCapacityBytes:(capacitySum-usedSum)/window};
    }
    return {schema:1,windows:complete,rows,groups,rounds,states,
        settings:{decay:st.adapt_decay,margin:st.promotion_margin,globalBySize:!!st.global_allocation_by_size,globalBestFit:!!st.global_allocation_best_fit},
        observed:{...summary(actual),ready,readyBytes,evictedBlobBytes:null,unusedEvictions:null,loadedEvictions:null,resizeIn:null,resizeOut:null,resizeBytes:null},
        policies:ps.map(p=>({name:p.name,mode:p.mode,decay:p.decay,margin:p.margin,penalty:p.penalty??null,...summary(p.s)})),
        limitations:[
            "Bounded one-for-one ranking, not bit-exact runtime replay. Layer-policy ties are deterministic.",
            "Uses recorded rounds, caps, protection and live slot prefix, not counterfactual scheduling.",
            "Immediate swaps; no RAM spare limits, DMA delay, copy failure or transient swap holes.",
            "Restore empty slots when observed occupied, using recorded layer or size, not expert ID.",
            "Heat reconstruction uses decode routes and approximate prompt seeding; missing drafter/prefill details remain.",
            "Scalar decay and margin only; default reference assumes a local scalar source trace.",
            "Group-miss bytes are a cost proxy, not measured PCIe traffic. Evicted blob bytes are not D2H traffic.",
            "Unused capacity means internal fragmentation in occupied slots, excluding empty live slots.",
            "Fixed routes; no throughput or quality prediction."
        ]};
}

function selfTest(){
    const check=(a,b,msg)=>{if(JSON.stringify(a)!==JSON.stringify(b))throw Error(msg+": "+JSON.stringify(a));};
    const p={mode:"best-fit",margin:1.5,heat:Float32Array.from([10,20,19,1,0,0,2,50,0]),res:Int32Array.from([0,-1,-1,1,-1,-1,2,-1,-1])};
    const s=[100,200,300],c=[100,200,300],pairs=a=>a.map(x=>[x.in,x.out,x.slot]);
    check(pairs(rankSwaps(p,s,c,3,new Set(),2)),[[1,3,1],[2,6,2]],"original fixture");
    p.heat[2]=17;
    check(pairs(rankSwaps(p,s,c,3,new Set(),2)),[[1,3,1],[7,6,2]],"adjusted fixture");
    p.heat[2]=19;
    check(pairs(rankSwaps({...p,penalty:1},s,c,3,new Set(),2)),[[7,6,2],[1,0,0]],"slot cost");
    check(pairs(rankSwaps(p,s,c,3,new Set([3]),1)),[[1,6,2]],"protected and cap");
    const q={...p,res:Int32Array.from([0,1,-1,-1,-1,-1,2,-1,-1]),heat:Float32Array.from([20,1,0,0,60,0,100,0,0])};
    check(pairs(rankSwaps(q,s,c,3,new Set(),1)),[[4,1,1]],"physical capacity retained");
    check(pairs(rankSwaps(q,s,c,3,new Set([1]),3)),[],"protected resident");
    check(pairs(rankSwaps({...p,mode:"equal-size"},s,c,3,new Set(),2)),[[7,6,2],[1,0,0]],"equal size");
    const ev=[
        {event:"start",schema:1,layers:2,experts_per_layer:2,layer_bytes:[100,300],slot_bytes:[100,300],usage:[[0,10],[1,20],[2,1]]},
        {event:"state",slots:2,residency:[0,-1,1,-1],protected:[]},
        {event:"adapt_round",cap:1,planned:0},
        {event:"window_begin",window:1},
        {event:"demand",window:1,layer:0,rows:1,k:1,ids:[1],kind:[-1]},
        {event:"demand",window:1,layer:1,rows:1,k:1,ids:[0],kind:[0]},
        {event:"window_end",window:1,ok:true,complete_routes:true},
        {event:"state",slots:1,delta:[[2,-1]],protected:[]},
        {event:"state",slots:2,delta:[[2,1]],protected:[]},
        {event:"window_begin",window:2},
        {event:"demand",window:2,layer:0,rows:1,k:1,ids:[1],kind:[-1]},
        {event:"demand",window:2,layer:1,rows:1,k:1,ids:[0],kind:[0]},
        {event:"window_end",window:2,ok:true,complete_routes:true},
        {event:"end",complete_windows:2,open_window:false}
    ].map((e,i)=>({...e,seq:i+1}));
    const r=simulate(ev,{policies:[{name:"best",mode:"best-fit",decay:.98,margin:4}]}).policies[0];
    check([r.swaps,r.rowHit,r.resizeIn,r.resizeOut,r.crossSizeSwaps,r.meanUnusedCapacityBytes],[1,.5,1,1,1,100],"replay/resize/fragmentation");
    let failed=false;try{simulate(ev.slice(0,-1));}catch{failed=true;}
    check(failed,true,"missing footer");
    return "9 synthetic tests passed";
}
module.exports={rankSwaps,defaultPolicies,simulate,selfTest};
if(require.main===module){
    const fs=require("node:fs"),z=require("node:zlib"),crypto=require("node:crypto");
    if(process.argv[2]==="--self-test"){console.log(selfTest());process.exit(0);}
    const path=process.argv[2],out=process.argv[3];
    if(!path)throw Error("usage: node tools/expert-cache-slot-swaps.cjs TRACE.jsonl[.gz] [RESULT.json]");
    const input=fs.readFileSync(path),raw=path.endsWith(".gz")?z.gunzipSync(input):input;
    const events=raw.toString("utf8").trimEnd().split("\n").map(JSON.parse);
    const result=simulate(events);
    result.traceSha256=crypto.createHash("sha256").update(raw).digest("hex");
    const json=JSON.stringify(result,null,2)+"\n";
    if(out)fs.writeFileSync(out,json);else process.stdout.write(json);
}
