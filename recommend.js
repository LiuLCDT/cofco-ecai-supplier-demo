'use strict';
const required={
  '基本信息':['一级类目','二级类目','三级类目'],
  '入库记录':['集团企业','状态','入库等级','备注'],
  '中标记录':['项目名称','中标金额(万元)','品类','采购单位','区域'],
  '履约评价':['集团企业','评价年度','评级','平均分','评价意见'],
  '资质证照':['证书名称','有效期至','状态','状态码'],
  '风险信息':['风险描述','处理状态']
};
const sheets=Object.keys(required);
let catalog;
const parsedQueries=new Map();
const $ = id => document.getElementById(id);
const messages = $('chatMessages');
const welcome = messages.innerHTML;
let supplierIndex, activeSource, loading = false, loadSequence = 0;
const esc = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const pendingRequests=new Set();
function resetChat() {
  for(const request of pendingRequests)request.abort();
  pendingRequests.clear();
  messages.innerHTML=welcome;
  $('userInput').value='';
}
let excelReady;
function loadExcelParser(){
  if(!excelReady)excelReady=Promise.all([['ExcelJS','exceljs'],['JSZip','jszip']].map(([global,name])=>{
    if(window[global])return;
    return new Promise((resolve,reject)=>{
      const script=document.createElement('script');script.src='vendor/'+name+'.min.js';
      script.onload=resolve;
      script.onerror=()=>{script.remove();reject(Error('Excel 读取组件加载失败，请重试'));};
      document.head.append(script);
    });
  })).catch(error=>{excelReady=null;throw error;});
  return excelReady;
}
function indexTables(tables){
  const index=new Map();
  for(const [i,name] of sheets.entries()){
    const [headers,...rows]=tables[name]||[];
    if(!headers)throw Error('请使用 v4 模板，缺少「'+name+'」');
    for(const col of ['供应商编码','供应商名称',...required[name]])if(!headers.includes(col))throw Error(name+'缺少「'+col+'」');
    for(const cells of rows){
      const record=Object.fromEntries(headers.map((key,j)=>[key,cells[j]||'']));
      const id=record['供应商编码'];
      if (!id || !record['供应商名称']) throw Error(name+'存在缺少供应商编码或名称的记录');
      if (!i) {
        if(index.has(id)) throw Error('基本信息中编码重复：'+id);
        index.set(id,Object.fromEntries(sheets.map(s=>[s,[]])));
      }
      const entry=index.get(id);
      if (!entry) throw Error(name+'含基本信息中不存在的编码：'+id);
      if(i && entry['基本信息'][0]['供应商名称']!==record['供应商名称']) throw Error(name+'的名称与基本信息不一致：'+id);
      entry[name].push(record);
    }
  }
  if(!index.size) throw Error('基本信息为空');

  return index;
}
async function loadSource(file) {
  const sequence=++loadSequence;
  loading=true; $('sendBtn').disabled=true;
  try {
    await loadExcelParser();
    const next=indexTables(await readLibraryTables(ExcelJS,JSZip,await file.arrayBuffer()));
    const nextCatalog=Recall.build(next);
    if(sequence!==loadSequence) return;
    supplierIndex=next; catalog=nextCatalog;parsedQueries.clear();
    activeSource=(file?'当前文件 · '+file.name:'默认演示库')+' · '+next.size+' 家';
    $('sourceStatus').textContent=activeSource; resetChat();
  } catch(e) {
    if(sequence===loadSequence) $('sourceStatus').textContent=(activeSource?activeSource+' ｜ ':'')+'加载失败：'+e.message;
  } finally {
    if(sequence===loadSequence){ loading=false; $('sendBtn').disabled=!supplierIndex; }
  }
}
const profileDialog=$('profileDialog');
$('closeProfile').onclick=()=>profileDialog.close();
messages.addEventListener('click',event=>{
  const button=event.target.closest('.comparison .view-detail-btn[data-name]');
  if(!button)return;
  $('profileDialogTitle').textContent=button.dataset.name+' · 详细画像';
  profileDialog.showModal();
});
function admission(hit){
  return hit.memberships.map(r=>[r['集团企业'],r['状态'],r['入库等级'],r['备注']].filter(Boolean).join(' · ')).join('；')||'暂无记录';
}
function annual(hit){
  const r=hit.evaluation;
  return r?[r['集团企业'],r['评价年度']+' 年',r['评级']+' 级','均分 '+r['平均分']].join(' · '):'暂无记录';
}
function bidLabel(row){
  return [row['项目名称'],row['采购单位'],row['中标金额(万元)']+' 万元',row['区域']].filter(Boolean).join(' · ');
}
function certLabel(row){
  return [row['证书名称'],row['状态'],row['有效期至']].filter(Boolean).join(' · ');
}
function compare(hits,container){
  const fields=[
    ['入库记录',admission],['登记品类',h=>h.path],['年度履约评价',annual],
    ['同类中标',h=>h.comparable.slice(0,2).map(bidLabel).join('；')||'暂无相关记录'],
    ['累计中标',h=>h.bids.length+' 项 · '+Number(h.bids.reduce((t,b)=>t+Number(b['中标金额(万元)']),0).toFixed(1))+' 万元'],
    ['履约评价意见',h=>h.evaluation?.['评价意见']||'暂无记录'],
    ['资质证照',h=>h.certs.map(certLabel).join('；')||'暂无证照记录'],
    ['风险提示',h=>h.risk.map(r=>r['风险描述']).join('；')||'暂无相关记录']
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
      const facts=['登记品类：'+hit.path,'入库记录：'+admission(hit),'年度履约评价：'+annual(hit),
        ...hit.comparable.slice(0,2).map(b=>'历史中标：'+bidLabel(b)),
        ...hit.certs.map(c=>'证照：'+certLabel(c)),...hit.risk.map(r=>'风险：'+r['风险描述'])];
      if(hit.evaluation)facts.push('评价意见：'+hit.evaluation['评价意见']);
      return {packet:{id:'c'+index,supplier:'s'+index,facts},hit};
  });
}
function candidateCard(hit,index){
  const rank=index+1;
  const reason=hit.reason||hit.comparable[0]?.['项目名称']||'暂无相关中标记录';
  const sentence=reason.split(/[；;。！？\n]/).find(part=>part.trim())?.trim()||reason;
  const chars=Array.from(sentence);
  const brief=chars.length>42?chars.slice(0,41).join('')+'…':sentence;

  const metrics=[
    ['登记品类',hit.path.split('/').at(-1)],['累计中标',hit.bids.length+' 项'],
    ['年度履约',hit.evaluation ? hit.evaluation['评级'] : '暂无记录']

  ];
  return `<label class="rec-item">
    <input type="checkbox" value="${index}" aria-label="选择${esc(hit.name)}">
    <span class="rec-rank r${rank}">${rank}</span>
    <span class="rec-info">
      <span class="candidate-title"><strong class="rec-name">${esc(hit.name)}</strong>
        ${Number.isInteger(hit.matchScore) ? `<strong class="match-total">匹配度 ${hit.matchScore}%</strong>` : ''}
      </span>
      <span class="rec-meta">${metrics.map(([key,value])=>`<span class="m-item">${key} <strong>${esc(value||'—')}</strong></span>`).join('')}</span>
      <span class="candidate-reason" title="${esc(reason)}"><span class="reason-label">${hit.reason?'推荐理由':'项目经验'}</span>${esc(brief)}</span>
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
  $('userInput').value='';
  let hits;
  messages.insertAdjacentHTML('beforeend','<div class="message user"><div class="bubble">'+esc(text)+'</div></div>');
  const result=document.createElement('div'); result.className='rec-block'; messages.append(result);
  const ai=mode.value==='ai', controller=new AbortController();
  pendingRequests.add(controller);
  const question=result.previousElementSibling;
  requestAnimationFrame(()=>{
    if(messages.lastElementChild===result)question.scrollIntoView({block:'start'});
  });
  let source='规则匹配', plan, shortlist;
  const stage=async(action,payload)=>{
    const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(30000)]);
    if(onPages){
      const model=await import('./deepseek.mjs?v=v4-brief');
      return action==='parse'?model.parseDemand(payload,currentKey(),signal):model.evaluateCandidates(payload,currentKey(),signal);
    }
    const response=await fetch('/api/recommend',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({stage:action,...payload}),signal});
    if(!response.headers.get('content-type')?.includes('application/json'))throw Error('AI 接口不可用');
    const data=await response.json();
    if(!response.ok)throw Error(data.error||'模型服务暂不可用');
    return data;
  };
  let parseFallback=false;
  try{
    if(ai){
      result.textContent='正在识别采购品类…';
      plan=parsedQueries.get(text);
      if(!plan)try{
        plan=await stage('parse',{query:text,catalog});
        if(controller.signal.aborted)return;
        parsedQueries.set(text,plan);
      }catch(error){
        if(controller.signal.aborted)return;
        parseFallback=true;
      }
    }
    plan??=Recall.localPlan(text,catalog);
    shortlist=Recall.shortlist(text,plan,supplierIndex);
    if(!shortlist.length){result.textContent=(parseFallback?'AI 品类识别暂不可用，已尝试本地检索。':'')+'当前数据源未找到符合条件的供应商。';return;}
    hits=shortlist.slice(0,5);
    if(ai){
      const options=modelCandidates(shortlist);
      result.textContent='正在评估 '+options.length+' 家候选供应商…';
      const data=await stage('rank',{query:text,candidates:options.map(o=>o.packet)});
      if(controller.signal.aborted)return;
      hits=data.results.map(r=>({...options.find(o=>o.packet.id===r.id).hit,matchScore:r.matchScore,reason:r.reason}));
      source=parseFallback?'本地识别品类 · DeepSeek 推荐':'DeepSeek 推荐';
    }
  }catch{
    if(controller.signal.aborted)return;
    source='已使用规则匹配。';
    hits=shortlist?.slice(0,5)||[];
  }finally{pendingRequests.delete(controller);}
  const separator=source.endsWith('。')?'':' · ';
  if(!hits.length){result.textContent=source+separator+'当前数据源未找到符合条件的供应商。';return;}
  result.innerHTML=`<div class="rec-title"><span class="dot"></span>${esc(source)}${separator}${hits.length} 家<span class="count-tip">勾选至少两家进行对比</span></div>
    <div class="rec-list">${hits.map(candidateCard).join('')}</div>
    <button disabled class="compare-btn">对比选中供应商（0）</button><section class="comparison"></section>`;
  const selected=()=>Array.from(result.querySelectorAll('.rec-list input:checked'),el=>hits[Number(el.value)]);
  const btn=result.querySelector('button'), body=result.querySelector('section');
  result.querySelector('.rec-list').addEventListener('change',()=>{const count=selected().length;btn.disabled=count<2;btn.textContent=`对比选中供应商（${count}）`;body.replaceChildren()});
  btn.onclick=()=>compare(selected(),body);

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
catalog=Recall.build(supplierIndex);
activeSource='默认演示库 · '+supplierIndex.size+' 家 · '+catalog.paths.length+' 条分类路径 · 脱敏演示数据';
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
