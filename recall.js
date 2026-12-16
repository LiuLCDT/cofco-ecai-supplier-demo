'use strict';

// Category planning stays independent of supplier identities and model scores.
const Recall = (() => {
  const aliases = [
    [/运输|承运|运到|运往|转运/, ['公路运输服务']],
    [/盾构.*租|租.*盾构/, ['盾构设备租赁']],
    [/接口|系统打通|系统对接|系统实施|驻场运维|数据治理/, ['信息化服务']],
    [/审计|税务|内控/, ['会计、审计及税务服务']],
    [/机电安装|输送线.*安装|安装.*输送线/, ['机械设备安装工程']],
    [/包装袋|面粉袋|编织袋/, ['包装材料','编织袋','纸袋','复合袋']],
    [/钢结构|钢梁|型钢/, ['钢结构材料','型材','其他金属材料制品']],
    [/生鲜乳|原奶|鲜牛乳/, ['生鲜乳','生奶']],
    [/瓶坯|瓶胚/, ['饮料PET瓶坯','中可包材原料']],
    [/肠衣/, ['肉制品肠衣','肠衣类']]
  ];
  function pathsOf(info) {
    const levels = ['一级类目','二级类目','三级类目'].map(k=>String(info[k]||'').split(/\r?\n/));
    return [...new Set(levels[2].map((_,i)=>levels.map(col=>(col[i]||'').trim()).filter(Boolean).join('/')).filter(Boolean))];
  }
  function build(index) {
    const paths=new Set(), bids=new Set();
    for(const e of index.values()){
      for(const p of pathsOf(e['基本信息'][0])) paths.add(p);
      for(const b of e['中标记录']) if(b['品类']) bids.add(b['品类']);
    }
    return {paths:[...paths].sort(),bidCategories:[...bids].sort()};
  }
  function localPlan(query,catalog){
    const terms=new Set(), route=/运输|承运|运到|运往|转运/.test(query)&&!/运输设备|运输包装/.test(query);
    for(const [pattern,labels] of aliases)if(pattern.test(query))labels.forEach(label=>terms.add(label));
    if(route) return {paths:catalog.paths.filter(p=>p.endsWith('/公路运输服务')),bidCategories:catalog.bidCategories.filter(c=>c==='公路运输服务')};
    const match=label=>label && label!=='其他' && (terms.has(label)||query.includes(label));
    const paths=new Set();
    for(const p of catalog.paths){
      const levels=p.split('/');
      const depth=levels.findIndex(match);
      if(depth>=0)paths.add(levels.slice(0,depth+1).join('/'));
    }
    return {paths:[...paths],bidCategories:catalog.bidCategories.filter(match)};
  }
  const normalize=s=>String(s||'').toLowerCase().replace(/公斤/g,'kg').replace(/\s+/g,'').replace(/系统打通|系统对接|接口对接/g,'接口集成').replace(/财报审计/g,'财务报表审计');
  function features(q){
    const text=normalize(q).replace(/有类似项目经验|优先推荐|供应商|类似项目|同类项目|年度框架|推荐几家|采购|需要|服务|项目|经验|年度|预算|金额|采购单位|集团企业/g,' ');
    const parts=new Set();
    for(const word of text.split(/[^\p{L}\p{N}]+/u))for(let i=0;i<word.length-1;i++)parts.add(word.slice(i,i+2));
    return [...parts];
  }
  const vocabularies=new WeakMap();
  function vocabulary(index){
    if(vocabularies.has(index))return vocabularies.get(index);
    const units=new Set(), certificates=new Set(), regions=new Set();
    for(const entry of index.values()){
      for(const [table,field] of [['入库记录','集团企业'],['履约评价','集团企业'],['中标记录','采购单位']]){
        for(const row of entry[table]||[])if(row[field])units.add(row[field]);
      }
      for(const c of entry['资质证照']||[])if(c['证书名称'])certificates.add(c['证书名称']);
      for(const b of entry['中标记录']||[]){
        const pair=String(b['区域']||'').split('→');
        if(pair.length===2)pair.forEach(r=>regions.add(r.trim()));
      }
    }
    const v={units:[...units].sort((a,b)=>b.length-a.length),certificates:[...certificates],regions:[...regions].filter(Boolean)};
    vocabularies.set(index,v);return v;
  }
  function buyerFor(text,units){
    const exact=units.find(u=>text.includes(u));
    if(exact)return exact;
    const shorthand={'中粮信科':'信科','中粮家佳康':'家佳康','蒙牛乳业':'蒙牛','中粮可口可乐':'中粮可乐'};
    return units.find(u=>shorthand[u] && text.includes(shorthand[u]));
  }
  function certificateRequirements(text,names){
    const compact=s=>s.toLowerCase().replace(/\s/g,'');
    const clauses=compact(text).split(/[，,；;。！？]/);
    const required=[],preferred=[];
    for(const name of names){
      const label=compact(name), words=[label];
      const numeral=label.match(/iso(?:\/iec)?([0-9-]+)/);
      if(numeral)words.push(numeral[1],label.replace(numeral[0],''));
      const acronym=label.match(/[（(]([a-z]+)[）)]/);
      if(acronym)words.push(acronym[1],label.split(/[（(]/)[0].replace(/证书$/,''));
      words.push(label.replace(/认证|证书/g,''));
      for(const clause of clauses){
        const word=words.find(w=>w.length>=3 && clause.includes(w));
        if(!word)continue;
        const before=clause.slice(0,clause.indexOf(word)), after=clause.slice(clause.indexOf(word)+word.length);
        if(/(?:无需|不(?:要求|需要|强制)|没有|不必|无须)[^但而]{0,18}$/.test(before)||/^(?:证书|认证)?(?:无需|不要求|非必需)/.test(after))continue;
        const strict=/(?:必须|须|仅限|要求|只考虑|仅考虑|必备|需持有|持有有效)/.test(clause);
        (strict?required:preferred).push(name);break;
      }
    }
    return {required,preferred};
  }
  function requestedRoute(text,regions){
    const q=text.replace(/[省市\s]/g,'');
    for(const from of regions)for(const to of regions){
      if(from===to)continue;
      const i=q.indexOf(from),j=q.indexOf(to,i+from.length);
      if(i>=0&&j>i&&/^(?:运往|送往|运送到|运到|运至|发往|到|至|→)$/.test(q.slice(i+from.length,j)))return [from,to];
    }
    return null;
  }
  function shortlist(query,plan,index){
    const terms=features(query), money=query.replace(/[,，](?=\d{3})/g,'').match(/(\d+(?:\.\d+)?)\s*(亿|万)/);
    const budget=money?Number(money[1])*(money[2]==='亿'?10000:1):0;
    const vocab=vocabulary(index), buyer=buyerFor(query,vocab.units);
    const route=requestedRoute(query,vocab.regions);
    const yearMatch=query.match(/(20\d{2})\s*年/);
    const asOfYear=Number(new Date().getFullYear());
    const evaluationYear=yearMatch?Number(yearMatch[1]):/上年|上一年|去年/.test(query)?asOfYear-1:0;
    const gradeMatch=query.match(/(?:履约|评价|评级)[^，。；]{0,12}?([ABCD])\s*级/i);
    const strictGrade=gradeMatch && /仅|只|必须|须达到|要求/.test(query);
    const hardMember=buyer && /(?:仅|只|必须|须).{0,18}(?:入库|在库|库内)/.test(query);
    const requirements=certificateRequirements(query,vocab.certificates);
    const all=[];
    for(const entry of index.values()){
      const overview=entry['基本信息'][0], paths=pathsOf(overview), bids=entry['中标记录'];
      const selected=paths.filter(p=>plan.paths.some(k=>p===k||p.startsWith(k+'/')));
      const scoped=entry['入库记录'].filter(r=>!buyer||r['集团企业']===buyer);
      const active=scoped.filter(r=>!(/失信|黑名单|出库|淘汰/.test((r['状态']||'')+(r['备注']||''))));
      if((scoped.length&&!active.length)||(hardMember&&!active.length))continue;
      const certs=entry['资质证照']||[];
      const current=new Set(certs.filter(c=>['valid','expiring'].includes(c['状态码'])).map(c=>c['证书名称']));
      if(requirements.required.some(name=>!current.has(name)))continue;
      const hasCert=requirements.preferred.some(name=>current.has(name));
      const ranked=[];let reverse=false;
      for(const b of bids){
        const title=normalize(b['项目名称']).split('·')[0];
        const nameHits=terms.reduce((n,t)=>n+Number(title.includes(t)),0);
        const catHit=plan.bidCategories.includes(b['品类']) || selected.some(p=>p.split('/').includes(b['品类']));
        if(!catHit && !(selected.length && nameHits>=2))continue;
        const gap=budget?Math.abs(Number(b['中标金额(万元)'])-budget):0;
        const pair=String(b['区域']||'').split('→').map(r=>r.trim());
        const direct=route && pair[0]===route[0] && pair[1]===route[1];
        if(route && pair[0]===route[1] && pair[1]===route[0]){reverse=true;continue;}
        const areaHit=String(b['区域']||'').split(/[、，,；→]/).some(a=>a.length>=2&&query.includes(a));
        ranked.push({b,direct,points:nameHits*4+Number(catHit)*2+Number(areaHit),gap});
      }
      if((reverse || !selected.length) && !ranked.length)continue;
      ranked.sort((a,b)=>Number(b.direct)-Number(a.direct)||b.points-a.points||a.gap-b.gap);
      const evaluations=entry['履约评价'].filter(e=>!evaluationYear || Number(e['评价年度'])===evaluationYear).sort((a,b)=> Number(buyer===b['集团企业'])-Number(buyer===a['集团企业']) || Number(b['评价年度'])-Number(a['评价年度']) || a['集团企业'].localeCompare(b['集团企业'],'zh'));
      if(strictGrade && (!evaluations[0] || (buyer && evaluations[0]['集团企业']!==buyer) || evaluations[0]['评级']!==gradeMatch[1].toUpperCase()))continue;
      const risk=entry['风险信息'].filter(r=>!['已关闭','已整改','已澄清'].includes(r['处理状态']));
      const top=ranked[0],hit={entry,overview,name:overview['供应商名称'],bids,comparable:ranked.slice(0,3).map(r=>r.b),memberships:scoped,evaluation:evaluations[0]||null,risk,certs,path:selected[0]||paths[0]};
      all.push({hit,direct:Boolean(top?.direct),points:(top?.points||0)+Number(Boolean(buyer&&active.length))*2+Number(Boolean(hasCert))*4,
        gap:top?.gap??Infinity,group:top?.b['项目名称']?.split('·')[0].trim()||hit.path});
    }
    all.sort((a,b)=>Number(b.direct)-Number(a.direct)||b.points-a.points || a.gap-b.gap || Number(b.hit.evaluation?.['平均分']||0)-Number(a.hit.evaluation?.['平均分']||0));
    // Spread equally relevant suppliers over distinct project specialties in broad searches.
    const selected=[], groups=new Set(),deferred=[];
    for(const r of all){
      if(all.length>20 && !route && !budget && r.points===all[0].points && groups.has(r.group)){deferred.push(r);continue;}
      if(r.points!==all[0].points && deferred.length){selected.push(...deferred.splice(0));}
      selected.push(r);groups.add(r.group);
    }
    return selected.concat(deferred).slice(0,20).map(r=>r.hit);
  }
  return {build,localPlan,shortlist};
})();
