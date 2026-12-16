import {evaluateCandidates,parseDemand} from '../deepseek.mjs';
export default async function handler(req,res){
  res.setHeader('Cache-Control','no-store');
  if(req.method!=='POST')return res.status(405).json({error:'请使用 POST'});
  if(!process.env.DEEPSEEK_API_KEY)return res.status(503).json({error:'服务端尚未配置 DeepSeek Key'});
  const {query,candidates}=req.body??{};
  if(typeof query!=='string'||!query.trim()||query.length>2000)return res.status(400).json({error:'请输入有效的采购需求'});
  if(req.body.stage==='parse'){
    const catalog=req.body.catalog;
    if(!catalog||!['paths','bidCategories'].every(k=>Array.isArray(catalog[k])&&catalog[k].every(v=>typeof v==='string'))||JSON.stringify(catalog).length>60000)
      return res.status(400).json({error:'分类目录格式不正确'});
    try{return res.status(200).json(await parseDemand({query,catalog},process.env.DEEPSEEK_API_KEY,AbortSignal.timeout(25000),process.env.DEEPSEEK_MODEL));}
    catch{return res.status(502).json({error:'AI 品类识别暂不可用'});}
  }
  if(!Array.isArray(candidates)||!candidates.length||candidates.length>20||
    candidates.some(c=>!c||typeof c.id!=='string'||typeof c.supplier!=='string'||!Array.isArray(c.facts)||!c.facts.length||c.facts.some(f=>typeof f!=='string'))||JSON.stringify(candidates).length>150000)
    return res.status(400).json({error:'需求或候选数据超出本次演示范围'});
  try{
    return res.status(200).json(await evaluateCandidates({query,candidates},process.env.DEEPSEEK_API_KEY,AbortSignal.timeout(25000),process.env.DEEPSEEK_MODEL));
  }catch(e){return res.status(502).json({error:e.name==='TimeoutError'?'模型响应超时':(e.message.startsWith('Key 验证失败')?'模型鉴权失败':'模型未返回可核验的推荐结果')});}
}
