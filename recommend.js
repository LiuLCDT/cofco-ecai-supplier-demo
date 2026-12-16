'use strict';
const sheets = ['供应商总览','基本信息','资质证照','入库记录','中标记录','履约评价','风险信息','供应能力'];
const required = [
  ['综合评分','综合评级','入库等级','入库状态'], ['所属行业'], ['证书名称','状态'], ['集团企业'],
  ['中标编号','项目名称','采购单位','中标金额(万元)'], ['中标编号','评价意见'],
  ['风险等级','处理状态'], ['二级类目','可提供产品或服务','服务区域或线路','已完成项目','交付条件与能力边界']
];
const $ = id => document.getElementById(id);
const messages = $('chatMessages');
const welcome = messages.innerHTML;
let supplierIndex, activeSource, loading = false, loadSequence = 0;
const esc = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let pendingRequest;
function resetChat() { pendingRequest?.abort(); messages.innerHTML=welcome; $('userInput').value=''; }
let excelReady;
function loadExcelParser(){
  if(!excelReady) excelReady=new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    script.src='vendor/exceljs.min.js';
    script.onload=resolve;
    script.onerror=()=>{excelReady=null;script.remove();reject(Error('Excel 读取组件加载失败，请重试'));};
    document.head.append(script);
  });
  return excelReady;
}
async function parseBook(buffer) {
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(buffer);
  const tables={};
  for(const name of sheets){
    const sheet=book.getWorksheet(name);
    sheet?.eachRow(row=>{
      const cells=Array.from({length:row.cellCount},(_,i)=>row.getCell(i+1).text.trim());
      if(!tables[name] && cells.includes('供应商编码')) tables[name]=[];
      if(tables[name]) tables[name].push(cells);
    });
  }
  return indexTables(tables);
}
function indexTables(tables){
  const index=new Map();
  for(const [i,name] of sheets.entries()){
    if (!tables[name] && ['基本信息','资质证照'].includes(name) && tables['供应商总览']?.[0]?.includes('演示综合评分')) continue;
    const [rawHeaders,...rows]=tables[name] || [];
    const aliases={'演示综合评分':'综合评分','演示综合评级':'综合评级','入库定级':'入库等级'};
    const headers=rawHeaders?.map(key=>name==='供应商总览' ? aliases[key]||key : key);
    if(!headers) throw Error('缺少工作表或表头「'+name+'」');
    for(const col of ['供应商名称',...required[i]]) if(!headers.includes(col)) throw Error(name+'缺少「'+col+'」');
    for(const cells of rows){
      const record=Object.fromEntries(headers.map((key,j)=>[key,cells[j]||'']));
      const id=record['供应商编码'];
      if (!id || !record['供应商名称']) throw Error(name+'存在缺少供应商编码或名称的记录');
      if (!i) {
        if(index.has(id)) throw Error('总览中编码重复：'+id);
        index.set(id,Object.fromEntries(sheets.map(s=>[s,[]])));
      }
      const entry=index.get(id);
      if (!entry) throw Error(name+'含总览中不存在的编码：'+id);
      if(i && entry['供应商总览'][0]['供应商名称']!==record['供应商名称']) throw Error(name+'的名称与总览不一致：'+id);
      entry[name].push(record);
    }
  }
  if(!index.size) throw Error('供应商总览为空');
  for(const [id,entry] of index) if(!entry['供应能力'].length) throw Error(id+'缺少供应能力');
  return index;
}
async function loadSource(file) {
  pendingRequest?.abort();
  const sequence=++loadSequence;
  loading=true; $('sendBtn').disabled=true;
  try {
    await loadExcelParser();
    const next=await parseBook(await file.arrayBuffer());
    if(sequence!==loadSequence) return;
    supplierIndex=next;
    activeSource=(file?'当前文件 · '+file.name:'默认演示库')+' · '+next.size+' 家';
    $('sourceStatus').textContent=activeSource; resetChat();
  } catch(e) {
    if(sequence===loadSequence) $('sourceStatus').textContent=(activeSource?activeSource+' ｜ ':'')+'加载失败：'+e.message;
  } finally {
    if(sequence===loadSequence){ loading=false; $('sendBtn').disabled=!supplierIndex; }
  }
}
// Each group names a purchasing category and common ways buyers describe it.
const categoryTerms={
  '包装材料':'面粉包装 包装袋 面粉袋 面粉纸袋 编织袋 复合袋 瓦楞箱 卷膜 包装纸袋',
  '公路运输服务':'公路运输 物流承运 运到 运往 运送 发运 承运 货运 运力 运输公司',
  '机械设备安装工程':'机电安装 设备安装 输送线安装 安装工程 整线安装 安装一条 输送机安装',
  '钢结构材料':'钢结构 钢材 型钢 钢柱 桁架 钢梁 钢构件',
  '盾构设备租赁':'盾构机租赁 盾构设备租赁 盾构整机租赁 租盾构',
  '原粮':'原粮 小麦 玉米 稻谷',
  '食用油脂':'食用油 植物油 豆油 菜籽油 棕榈油',
  '饲料原料':'饲料原料 豆粕 胚芽粕 麸皮',
  '粮油加工设备':'粮油加工设备 清理筛 压榨机 碾米机',
  '质量检测仪器':'检测仪器 分析仪 检测仪 测定仪 水分仪',
  '生鲜乳':'鲜奶 生鲜奶 生鲜乳 牛乳 原奶 生牛奶 鲜牛奶 奶源',
  '乳品无菌包材':'无菌包 无菌砖 无菌枕 钻石包 奶盒 乳品包材',
  '饮料PET瓶坯':'瓶坯 瓶胚',
  '食品级二氧化碳':'二氧化碳 co2 co₂ 干冰',
  '肉制品肠衣':'肠衣',
  '信息化服务':'系统对接 接口对接 接口集成 系统实施 驻场运维 数据治理',
  '会计、审计及税务服务':'审计 税务 内控',
  '型材':'钢结构 钢材 型钢','其他金属材料制品':'钢结构 钢柱 桁架',
  '设施设备及资材租赁服务':'盾构',
  '生奶':'生鲜乳 原奶 牛乳','中可包材原料':'瓶坯 瓶胚',
  '纸盒':'无菌砖 无菌纸盒','肠衣类':'肠衣',
  '成品油':'豆油 菜籽油 食用油','筛分设备':'清理筛',
  '制油设备':'压榨机','其他谷物设备及配件':'碾米机',
  '光谱分析仪器':'近红外','物性分析仪器':'水分仪 水分测定',
  '微生物检测仪器':'微生物检测','小麦副产品':'麸皮',
  '纸箱':'瓦楞箱','编织袋':'面粉包装 包装袋','纸袋':'面粉包装 包装袋'
};
const categoryOf=cap=>cap['三级类目']||cap['二级类目'];
function requestCategories(text){
  const available=new Map();
  for(const entry of supplierIndex.values())for(const cap of entry['供应能力']){
    const category=categoryOf(cap);
    if(!available.has(category))available.set(category,[]);
    available.get(category).push(cap);
  }
  const found=new Set();
  const clauses=text.toLowerCase().split(/[；;。]|同时采购|另外采购/);
  for(const clause of clauses){
    // Grain names describe the cargo in a transport request.
    if(/运输|物流|货运|承运|运到|运往|运送|发往|从.{1,12}运至/.test(clause) && !/运输设备|运输包装/.test(clause) && available.has('公路运输服务')){
      found.add('公路运输服务');continue;
    }
    if(/盾构/.test(clause) && /租/.test(clause) && available.has('盾构设备租赁')){
      found.add('盾构设备租赁');continue;
    }
    for(const [category,caps] of available){
      const terms=(categoryTerms[category]||'').split(' ').filter(Boolean);
      const alias=terms.some(term=>clause.includes(term.toLowerCase()));
      // Equipment, feed and dairy packaging may mention their input material.
      if(category==='原粮' && /胚芽粕|麸皮|碾米机|分析仪|测定仪/.test(clause))continue;
      if(category==='食用油脂' && /压榨机/.test(clause))continue;
      if(category==='公路运输服务' && !terms.some(term=>clause.includes(term)))continue;
      if(category==='生鲜乳' && /无菌包|无菌砖|无菌枕|奶盒/.test(clause))continue;
      if(alias || clause.includes(category.toLowerCase()) ||
        caps.some(cap=>cap['可提供产品或服务'] && clause.includes(cap['可提供产品或服务'].toLowerCase())))found.add(category);
    }
  }
  if(!found.size){
    let best=0;
    for(const [category,caps] of available){
      const score=Math.max(...caps.map(cap=>productOverlap(text,cap['可提供产品或服务'])));
      if(score>best){found.clear();best=score;}
      if(score===best && score>=2)found.add(category);
    }
    if(!found.size)for(const [category,caps] of available){
      if(caps.some(cap=>cap['二级类目'] && text.includes(cap['二级类目'])))found.add(category);
    }
  }
  return found;
}
function productOverlap(query,product){
  const pairs=new Set();
  for(let i=0;i<product.length-1;i++){
    const pair=product.slice(i,i+2);
    if(!['服务','采购','项目','供货','供应','产品'].includes(pair) && query.includes(pair))pairs.add(pair);
  }
  return pairs.size;
}
function matches(text,cap,categories) {
  const cat=categoryOf(cap),item=cap['可提供产品或服务'],area=cap['服务区域或线路'],proof=cap['已完成项目'];
  if(!categories.has(cat))return 0;
  if(cat==='包装材料' && /面粉/.test(text))return /面粉厂/.test(proof)?3:/食品/.test(item)?1:0;
  if(cat==='公路运输服务'){
    const route=text.match(/(河南|山东|安徽|河北)(?:省)?(?:运到|运往|发往|到|至|→)(河南|山东|安徽|河北)/);
    if(route && area!==route[1]+'→'+route[2])return 0;
    if(/散装/.test(text)&&!item.includes('散装'))return 0;
    if(text.includes('小麦')&&!item.includes('小麦'))return 0;
  }
  if(cat==='机械设备安装工程' && /粮食|输送线/.test(text))return /粮食输送线整线安装/.test(item)?3:/输送机单机安装/.test(item)?1:0;
  const terms=(categoryTerms[cat]||'').split(' ').filter(term=>term && text.toLowerCase().includes(term.toLowerCase()));
  return (item && text.includes(item)) || terms.some(term=>item.includes(term)) ? 3 : 2;
}
function shortlist(text,categories) {
  const hits=[];
  for(const entry of supplierIndex.values()){
    const buyer=['信科','资本','家佳康'].find(unit=>text.includes(unit));
    const memberships=entry['入库记录'].filter(row=>!buyer || [row['集团企业'],row['来源单位']].some(unit=>unit?.includes(buyer)));
    const eligible=memberships.filter(row=>!/失信|黑名单|出库|淘汰/.test([row['状态'],row['库类别'],row['最新定级']].join(' ')));
    if(memberships.length && !eligible.length)continue;
    const ranked=entry['供应能力'].map(cap=>{
      const base=matches(text,cap,categories);
      const region=cap['服务区域或线路'].split(/[、，,；→]/).some(v=>v.length>=2 && text.includes(v));
      return {cap,rank:base && base+productOverlap(text,cap['可提供产品或服务'])*3+Number(region)+Number(Boolean(buyer && eligible.length))*2};
    }).filter(r=>r.rank).sort((a,b)=>b.rank-a.rank);
    if(!ranked.length) continue;
    const overview=entry['供应商总览'][0], {cap,rank}=ranked[0];
    const bids=entry['中标记录'], risk=entry['风险信息'].filter(r=>!['已关闭','已整改'].includes(r['处理状态']));
    const name=overview['供应商名称'], score=Number(overview['综合评分'])||0;
    const budget=text.replace(/(\d)[,，](?=\d{3})/g,'$1').match(/(\d+(?:\.\d+)?)\s*万/);
    const comparable=bids.filter(b=>(b['筑龙品类编码'] && b['筑龙品类编码']===cap['筑龙来源品类编码']) || b['品类']===categoryOf(cap));
    const gap=budget&&comparable.length?Math.min(...comparable.map(b=>Math.abs(Number(b['中标金额(万元)'])-Number(budget[1])))):Infinity;
    hits.push({comparable,entry,cap,name,score,rank,gap,overview,risk,bids});
  }
  return hits.sort((a,b)=>b.rank-a.rank || a.gap-b.gap || b.score-a.score).slice(0,20);
}
const profileDialog=$('profileDialog');
$('closeProfile').onclick=()=>profileDialog.close();
messages.addEventListener('click',event=>{
  const button=event.target.closest('.comparison .view-detail-btn[data-name]');
  if(!button)return;
  $('profileDialogTitle').textContent=button.dataset.name+' · 详细画像';
  profileDialog.showModal();
});
function performance(entry){
  const records=entry['履约评价'];
  const dimensions=['质量','交付','服务'];
  return dimensions.map(label=>{
    const scores=records.map(row=>row[label+'评分']).filter(value=>value!=null && value.trim()!=='' && Number.isFinite(Number(value)));
    if(!scores.length)return label+'暂无评分';
    const mean=scores.reduce((sum,value)=>sum+Number(value),0)/scores.length;
    return label+' '+mean.toFixed(1);
  }).join(' · ');
}
function compare(hits,container){
  const fields=[
    ['入库状态 / 等级',h=>h.overview['入库状态']+' / '+h.overview['入库等级']],['入库集团企业',h=>[...new Set(h.entry['入库记录'].map(r=>r['集团企业']))].join('、')||'暂无记录'],['综合评级',h=>h.overview['综合评级']],['综合评分',h=>h.score],
    ['产品或服务',h=>h.cap['可提供产品或服务']],['服务区域或线路',h=>h.cap['服务区域或线路']],
    ['同类项目示例',h=>h.cap['已完成项目']],['交付条件',h=>h.cap['交付条件与能力边界']],
    ['累计中标',h=>h.bids.length+'项 · '+Number(h.bids.reduce((t,b)=>t+Number(b['中标金额(万元)']),0).toFixed(1))+'万元'],
    ['履约评价均分',h=>performance(h.entry)],
    ['跟踪中的风险',h=>h.risk.map(r=>[r['适用单位'],r['业务平台'],r['风险描述']].filter(Boolean).join(' · ')).join('；')||'暂无未结风险记录']
  ];
  const names='<tr><th>供应商</th>'+hits.map(h=>'<th scope="col">'+esc(h.name)+'</th>').join('')+'</tr>';
  const matchRow=hits.every(h=>Number.isInteger(h.matchScore)) ?
    '<tr><th scope="row">匹配度</th>'+hits.map(({matchScore})=>
      `<td><strong class="match-total">${matchScore}%</strong></td>`
    ).join('')+'</tr>' : '';
  const inviteRow='<tr><th scope="row"><span class="invite-controls"><input type="checkbox" class="quote-all" aria-label="全选或取消全选邀请对象" title="全选 / 取消全选"><button type="button" class="view-detail-btn invite-selected" disabled>邀请报价</button></span></th>'+
    hits.map((h,index)=>`<td><input type="checkbox" class="quote-choice" value="${index}" aria-label="邀请${esc(h.name)}报价"></td>`).join('')+'</tr>';
  container.innerHTML='<h3>供应商横向对比</h3><div class="record-scroll"><table class="compare-table">'+names+matchRow+fields.map(([k,get])=>'<tr><th>'+k+'</th>'+hits.map(h=>'<td>'+esc(get(h))+'</td>').join('')+'</tr>').join('')+'<tr><th>操作</th>'+hits.map(h=>'<td><button type="button" class="view-detail-btn" data-name="'+esc(h.name)+'">查看详细画像</button></td>').join('')+'</tr>'+inviteRow+'</table></div>';
  const invite=container.querySelector('.invite-selected');
  const choices=()=>Array.from(container.querySelectorAll('.quote-choice:checked'),el=>hits[Number(el.value)].name);
  const all=container.querySelector('.quote-all');
  const boxes=container.querySelectorAll('.quote-choice');
  container.onchange=event=>{
    if(event.target===all) boxes.forEach(box=>{box.checked=all.checked});
    const count=choices().length;
    all.checked=count===boxes.length;
    all.indeterminate=count>0 && count<boxes.length;
    invite.disabled=count===0;
    invite.textContent=count?`邀请报价（${count}）`:'邀请报价';
  };
  invite.onclick=()=>window.alert('已邀请报价：'+choices().join('、'));
  container.scrollIntoView({block:'nearest'});
}
function modelCandidates(shortlisted){
  return shortlisted.map((hit,index)=>{
      const {overview,entry,cap,bids,comparable,risk}=hit;
      const facts=[cap['二级类目']+' '+cap['三级类目']+' · '+cap['可提供产品或服务'],
        cap['服务区域或线路'],cap['已完成项目'],cap['交付条件与能力边界'],
        '入库状态：'+overview['入库状态']+'；入库等级：'+overview['入库等级']+'；综合评级：'+overview['综合评级']+'；综合评分：'+overview['综合评分'],
        '入库集团企业：'+([...new Set(entry['入库记录'].map(r=>r['集团企业']))].join('、')||'暂无记录'),
        ...(comparable.length?comparable:bids).slice(0,2).map(b=>b['项目名称']+' · 历史合同 '+b['中标金额(万元)']+' 万元'),
        '历史履约评价均分：'+performance(entry),
        ...entry['履约评价'].slice(-1).map(e=>'履约评价：'+e['评价意见']),
        ...risk.map(r=>'风险：'+[r['适用单位'],r['业务平台'],r['风险描述']].filter(Boolean).join(' · '))].filter(Boolean);
      return {packet:{id:'c'+index,supplier:'s'+index,facts},hit};
  });
}
function candidateCard(hit,index){
  const rank=index+1;
  const metrics=[
    ['入库等级',hit.overview['入库等级']],['综合评级',hit.overview['综合评级']],
    ['累计中标',hit.bids.length+' 项'],['跟踪中风险',hit.risk.length+' 项']
  ];
  return `<label class="rec-item">
    <input type="checkbox" value="${index}" aria-label="选择${esc(hit.name)}">
    <span class="rec-rank r${rank}">${rank}</span>
    <span class="rec-info">
      <span class="candidate-title"><strong class="rec-name">${esc(hit.name)}</strong>
        ${Number.isInteger(hit.matchScore) ? `<strong class="match-total">匹配度 ${hit.matchScore}%</strong>` : ''}
      </span>
      <span class="rec-meta">${metrics.map(([key,value])=>`<span class="m-item">${key} <strong>${esc(value||'—')}</strong></span>`).join('')}</span>
      <span class="candidate-reason"><b>${hit.reason?'推荐理由':'项目经验'}</b>${esc(hit.reason||hit.cap['已完成项目'])}</span>
    </span>
  </label>`;
}
async function submit(text) {
  if(loading||!supplierIndex||!text.trim())return;
  if(onPages && mode.value==='ai' && !currentKey() && encryptedKey) await restoreUnlock();
  if(onPages && mode.value==='ai' && !currentKey()){
    if(dialog.open)return;
    pendingPrompt=text;
    $('userInput').value=text;
    enterKey();
    return;
  }
  resetChat();
  let hits;
  messages.insertAdjacentHTML('beforeend','<div class="message user"><div class="bubble">'+esc(text)+'</div></div>');
  const result=document.createElement('div'); result.className='rec-block'; messages.append(result);
  const categories=requestCategories(text);
  if(!categories.size || categories.size>3){
    result.textContent=categories.size?'本次需求涉及多个品类，请先选择一项采购对象。':'未识别到库中对应的采购品类，请补充产品或服务名称，例如「生鲜乳」「钢结构材料」或「盾构设备租赁」。';
    return;
  }
  const shortlisted=shortlist(text,categories);
  if(!shortlisted.length){result.textContent='当前数据源未找到符合条件的供应商。';return;}
  if(shortlisted.length===20 && categories.size===1 && shortlisted.every(h=>h.rank===shortlisted[0].rank) && shortlisted.every(h=>!productOverlap(text,h.cap['可提供产品或服务']))){
    const choices=[...new Set(shortlisted.map(h=>h.cap['可提供产品或服务']))].slice(0,3);
    result.textContent='该品类候选较多，请补充具体产品或服务，例如'+choices.join('、')+'。';return;
  }
  let source='规则匹配';
  if($('matchMode').value==='ai'){
    const controller=new AbortController(); pendingRequest=controller;
    result.textContent='DeepSeek 正在评估候选供应商…';
    try {
      const options=modelCandidates(shortlisted);
      const payload={query:text,candidates:options.map(o=>o.packet)};
      const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(30000)]);
      let data;
      if(onPages){
        const {evaluateCandidates}=await import('./deepseek.mjs?v=match1');
        data=await evaluateCandidates(payload,currentKey(),signal);
      }else{
        const response=await fetch('/api/recommend',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload),signal});
        if(!response.headers.get('content-type')?.includes('application/json'))throw Error('此站点尚未部署 AI 接口');
        data=await response.json();if(!response.ok)throw Error(data.error||'AI 服务暂不可用');
      }
      hits=data.results.map(r=>{const o=options.find(o=>o.packet.id===r.id);return {...o.hit,matchScore:r.matchScore,reason:r.reason};});
      source='DeepSeek 推荐';
    }catch(error){
      if(controller.signal.aborted)return;
      source=(error.name==='TimeoutError'?'模型响应超时':error.message)+' · 已使用规则匹配';
      hits=shortlisted.slice(0,5);
    }finally{if(pendingRequest===controller)pendingRequest=null;}
  }else hits=shortlisted.slice(0,5);
  if(!hits.length){result.textContent=source+' · 当前数据源未找到符合条件的供应商。';return;}
  result.innerHTML=`<div class="rec-title"><span class="dot"></span>${esc(source)} · ${hits.length} 家<span class="count-tip">勾选至少两家进行对比</span></div>
    <div class="rec-list">${hits.map(candidateCard).join('')}</div>
    <button disabled class="compare-btn">对比选中供应商（0）</button><section class="comparison"></section>`;
  const selected=()=>Array.from(result.querySelectorAll('.rec-list input:checked'),el=>hits[Number(el.value)]);
  const btn=result.querySelector('button'), body=result.querySelector('section');
  result.querySelector('.rec-list').addEventListener('change',()=>{const count=selected().length;btn.disabled=count<2;btn.textContent=`对比选中供应商（${count}）`;body.replaceChildren()});
  btn.onclick=()=>compare(selected(),body);
  result.scrollIntoView({block:'start'});
}
$('upload').onchange=e=>{const file=e.target.files[0];e.target.value='';if(file)loadSource(file)};
$('sendBtn').onclick=()=>submit($('userInput').value);
$('userInput').onkeydown=e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();submit(e.target.value)}};
document.querySelectorAll('[data-prompt]').forEach(b=>b.onclick=()=>submit(b.dataset.prompt));
const moreExamples=$('moreExamples');
for(const [category,prompt] of JSON.parse($('purchase-examples').textContent).slice(3)){
  moreExamples.add(new Option(category,prompt));
}
moreExamples.onchange=()=>{
  const prompt=moreExamples.value;
  moreExamples.selectedIndex=0;
  if(prompt)submit(prompt);
};
supplierIndex=indexTables(JSON.parse($('default-library').textContent));
activeSource='默认演示库 · '+supplierIndex.size+' 家 · '+new Set(Array.from(supplierIndex.values()).flatMap(entry=>entry['供应能力'].map(categoryOf))).size+' 个品类';
if(supplierIndex.values().next().value['供应商总览'][0]['档案来源'])activeSource+=' · 案例与评分含模拟数据';
$('sourceStatus').textContent=activeSource;
$('sendBtn').disabled=false;

const onPages=location.hostname.endsWith('.github.io');
let activeKey='', unlockUntil=0;
function currentKey(){return Date.now()<unlockUntil && (!encryptedKey || localStorage.getItem(storageName)===encryptedKey) ? activeKey : '';}
const mode=$('matchMode'), dialog=$('keyDialog');
mode.value='ai';
let pendingPrompt='';
const storageName='cofco-ecai-supplier-demo.key.v1';
let encryptedKey=null;
try { encryptedKey=localStorage.getItem(storageName); } catch {}
const encodeBytes=bytes=>btoa(String.fromCharCode(...new Uint8Array(bytes)));
const decodeBytes=text=>Uint8Array.from(atob(text),c=>c.charCodeAt(0));
// Store a non-exportable browser key and an encrypted, time-limited unlock record.
async function unlockRecord(action, value){
  const db=await new Promise((resolve,reject)=>{
    const request=indexedDB.open('cofco-ecai-demo-unlock',1);
    request.onupgradeneeded=()=>request.result.createObjectStore('sessions');
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error);
  });
  try {
    return await new Promise((resolve,reject)=>{
      const tx=db.transaction('sessions',action==='read'?'readonly':'readwrite');
      const store=tx.objectStore('sessions');
      const request=action==='read'?store.get('current'):action==='save'?store.put(value,'current'):store.delete('current');
      tx.oncomplete=()=>resolve(request.result);
      tx.onabort=()=>reject(tx.error);
    });
  } finally { db.close(); }
}
async function rememberUnlock(key,expires){
  const cipher=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const data=await crypto.subtle.encrypt({name:'AES-GCM',iv},cipher,new TextEncoder().encode(key));
  await unlockRecord('save',{cipher,iv,data,expires,owner:encryptedKey});
}
async function restoreUnlock(){
  try {
    const saved=await unlockRecord('read');
    if(!saved || saved.owner!==localStorage.getItem(storageName) || saved.expires<=Date.now())return;
    const bytes=await crypto.subtle.decrypt({name:'AES-GCM',iv:saved.iv},saved.cipher,saved.data);
    activeKey=new TextDecoder().decode(bytes);
    unlockUntil=saved.expires;
  } catch { /* Password unlock is still available if browser storage is unavailable. */ }
}
async function deriveKey(password,salt){
  const material=await crypto.subtle.importKey('raw',new TextEncoder().encode(password),'PBKDF2',false,['deriveKey']);
  return crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:600000,hash:'SHA-256'},material,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
function setupKeyForm(){
  const locked=Boolean(encryptedKey), remember=$('rememberKey').checked;
  $('keyRow').hidden=locked;
  $('rememberRow').hidden=locked;
  $('demoKey').required=!locked;
  $('passRow').hidden=!locked&&!remember;
  $('demoPass').required=locked||remember;
  $('demoPass').minLength=locked?1:6;
  $('forgetKey').hidden=!locked;
  $('keyLabel').textContent=locked?'解锁 DeepSeek 推荐':'DeepSeek 演示专用 Key';
  $('keyHelp').textContent=locked?'输入演示密码后，此浏览器可连续使用 24 小时。':remember?'设置至少 6 位的演示密码。此浏览器每 24 小时解锁一次。':'Key 仅在当前标签页使用。推荐时将需求和候选摘要发送给 DeepSeek。';
  $('applyKey').textContent=locked?'解锁':'启用推荐';
}
function enterKey(){
  dialog.querySelector('form').reset();
  $('keyError').hidden=true;
  setupKeyForm();
  dialog.showModal();
  $(encryptedKey?'demoPass':'demoKey').focus();
}
$('editKey').onclick=enterKey;
mode.onchange=async()=>{
  resetChat();
  if(onPages && mode.value==='ai' && !currentKey() && encryptedKey)await restoreUnlock();
  if(onPages && mode.value==='ai' && !currentKey())enterKey();
  $('editKey').hidden=!onPages || mode.value!=='ai' || !currentKey();
};
$('rememberKey').onchange=setupKeyForm;
$('cancelKey').onclick=()=>dialog.close();
$('forgetKey').onclick=()=>{
  if(!confirm('删除此浏览器保存的 Key？下次启用时需要重新输入。'))return;
  localStorage.removeItem(storageName);
  unlockRecord('delete').catch(()=>{});
  encryptedKey=null;activeKey='';resetChat();setupKeyForm();dialog.close();
};
dialog.onclose=()=>{
  dialog.querySelector('form').reset();
  const prompt=pendingPrompt;
  pendingPrompt='';
  if(currentKey() && prompt)submit(prompt);
  $('editKey').hidden=!currentKey();
};
dialog.querySelector('form').onsubmit=async event=>{
  event.preventDefault();
  const button=$('applyKey');
  if(button.disabled)return;
  button.disabled=true;
  const locked=Boolean(encryptedKey);
  try{
    let key=$('demoKey').value.trim();
    if(locked){
      const saved=JSON.parse(encryptedKey);
      const cipher=await deriveKey($('demoPass').value,decodeBytes(saved.salt));
      key=new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:decodeBytes(saved.iv)},cipher,decodeBytes(saved.data)));
    }else if(!key){throw Error('请输入 API Key');}
    else if($('rememberKey').checked){
      const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));
      const cipher=await deriveKey($('demoPass').value,salt);
      const data=await crypto.subtle.encrypt({name:'AES-GCM',iv},cipher,new TextEncoder().encode(key));
      if(!dialog.open)return;
      const record=JSON.stringify({salt:encodeBytes(salt),iv:encodeBytes(iv),data:encodeBytes(data)});
      localStorage.setItem(storageName,record); encryptedKey=record;
    }
    if(!dialog.open)return;
    const expires=Date.now()+24*60*60*1000;
    if(encryptedKey) await rememberUnlock(key,expires);
    activeKey=key;unlockUntil=expires;dialog.close();
  }catch{
    $('keyError').textContent=locked?'解锁失败，请检查密码。':'启用失败，请检查 Key 或关闭加密保存后重试。';
    $('keyError').hidden=false;
  }finally{button.disabled=false;}
};

if(onPages && encryptedKey) restoreUnlock().then(()=>{$('editKey').hidden=!currentKey() || mode.value!=='ai';});
