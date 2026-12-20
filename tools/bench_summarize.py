import json,glob,sys,os
rows=[]
for f in sorted(glob.glob(sys.argv[1] if len(sys.argv)>1 else '/srv/basalt/bench/20261220/*.json')):
    try: d=json.load(open(f))
    except Exception: continue
    if not d.get('results'): continue
    r={x['test']:x for x in d['results']}
    def g(t,k): 
        x=r.get(t); return x.get(k) if x else None
    ei=d.get('engine_info',{})
    rows.append((os.path.basename(f)[:-5], d.get('engine_version'), g('tg conv','tok_s'), g('tg struct','tok_s'), g('tg prose','tok_s'), g('pp16384','engine_tok_s'), g('pp65536','engine_tok_s'), g('tg conv','acceptance_pct'), g('tg struct','acceptance_pct'), g('tg conv','hit_pct'), ei.get('context'), ei.get('kv'), ei.get('expert_cache_mib'), ei.get('ram_experts_mib'), ' '.join(a for a in d.get('engine_args','').split('--max-context')[0].split()[2:])))
print(f"{'run':30s} {'eng':6s} {'conv':>6s} {'struct':>6s} {'prose':>6s} {'pf16k':>6s} {'pf64k':>6s} | {'acc_c':>5s} {'acc_s':>5s} {'hit_c':>5s} | {'ctx':>6s} {'kv':>5s} {'expMiB':>6s} {'ramMiB':>6s} | args")
for n,v,c,s,p,p1,p6,ac,as_,hc,ctx,kv,ec,re_,args in rows:
    fmt=lambda x,w=6,d=1: (f"{x:{w}.{d}f}" if isinstance(x,(int,float)) else f"{'-':>{w}}")
    print(f"{n:30s} {str(v):6s} {fmt(c)} {fmt(s)} {fmt(p)} {fmt(p1,6,0)} {fmt(p6,6,0)} | {fmt(ac,5,0)} {fmt(as_,5,0)} {fmt(hc,5,1)} | {str(ctx):>6s} {str(kv):>5s} {str(ec):>6s} {str(re_):>6s} | {args[:70]}")
