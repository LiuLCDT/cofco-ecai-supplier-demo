async function startProfile() {
  if(document.body.classList.contains('detail-only')){
    supplierData=SUPPLIER_DB['江苏金穗粮油有限公司'];
    const stage=document.getElementById('stage');
    document.querySelector('.page-wrap').replaceChildren(stage);
    stage.style.display='flex';
    stage.innerHTML=renderHead()+renderAiSection()+renderStats(false);
    renderAiMiniRadar();
    return;
  }
  const name = '华东重工装备制造有限公司';
  const ai = SUPPLIER_DB[name].ai;
  try {
    const response = await fetch('./huadong.json');
    if (!response.ok) throw new Error('画像数据加载失败');
    const { radar, summary, cards } = await response.json();
    const axes = ['basic', 'qualification', 'risk', 'evaluation', 'supply'];
    const emphasis = text => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;')
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
    ai.radar = axes.map(key => radar[key].score);
    AI_BRIEF[name] = axes.map(key => emphasis(radar[key].reason));
    ['overall', 'suitable_categories', 'risk_warning'].forEach((key, i) => {
      ai.concl[i][1] = emphasis(summary[key]);
    });
    ['company_strength', 'supply_match', 'cooperation_reputation', 'procurement_risk'].forEach((key, i) => {
      ai.cards[i].text = emphasis(cards[key].facts);
      ai.cards[i].concl = emphasis(cards[key].conclusion);
    });
    ai.date = 'iAgent 样例';
  } catch (error) {
    ai.date = '原型样例';
    console.warn(error);
  }
  initSearch();
  const id = new URLSearchParams(location.search).get('candidate');
  const candidate = supplierDB.find(item => item.id === id);
  if (!candidate) return;
  const stage = document.querySelector('#stage');
  document.querySelector('#emptyView').style.display = 'none';
  document.querySelector('#supInput').value = candidate.name;
  document.querySelector('#clearBtn').style.display = 'block';
  stage.style.display = 'flex';
  const metrics = [
    ['综合评分', candidate.score], ['评定等级', candidate.grade],
    ['累计中标', candidate.amount], ['中标项目', candidate.projectCount + ' 个']
  ];
  const rows = [
    ['服务区域', candidate.region], ['预估报价', candidate.quote],
    ['价格竞争力', candidate.price], ['质量水平', candidate.quality],
    ['交付能力', candidate.delivery], ['服务能力', candidate.service],
    ['行业经验', candidate.experience], ['风险等级', candidate.risk === 'low' ? '低' : '中']
  ];
  stage.innerHTML = `<section class="card"><h2>${candidate.name}</h2><p>机电安装工程 · 推荐匹配度 ${candidate.match}%</p></section>
    <section class="card"><h3>推荐依据</h3><p>${candidate.reason}</p></section>
    <section class="candidate-metrics">${metrics.map(([label,value]) => `<div class="card">${label}<h2>${value}</h2></div>`).join('')}</section>
    <section class="card"><h3>供应能力与合作信息</h3><table><tbody>${rows.map(([label,value]) => `<tr><td>${label}</td><td>${value}</td></tr>`).join('')}</tbody></table></section>`;
}
