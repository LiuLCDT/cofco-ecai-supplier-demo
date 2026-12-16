// Local preview with the same handler as the hosted function.
import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {extname} from 'node:path';
import handler from './api/recommend.mjs';
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.json':'application/json','.xlsx':'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'};
const files=new Set(['index.html','recommend.html','legacy.html','profile.html','platform.css','profile-demo.js','recommend.js','candidates.js','huadong.json','vendor/exceljs.min.js','vendor/jszip.min.js','library.js','recall.js','data/供应商推荐库.xlsx']);
http.createServer(async(req,res)=>{
  try{
    const path=decodeURIComponent(new URL(req.url,'http://localhost').pathname.slice(1));
    if(path==='api/recommend'){
      let chunks=[],bytes=0;
      for await(const chunk of req){bytes+=chunk.length;if(bytes>900000){res.writeHead(413).end();return;}chunks.push(chunk);}
      req.body=JSON.parse(Buffer.concat(chunks).toString()||'{}');
      res.status=n=>{res.statusCode=n;return res;};
      res.json=data=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(data));};
      await handler(req,res);return;
    }
    const name=path||'index.html';if(!files.has(name)){res.writeHead(404).end();return;}
    const content=await readFile(new URL(name,import.meta.url));res.setHeader('Content-Type',types[extname(name)]);res.end(content);
  }catch{res.writeHead(400).end();}
}).listen(8766,'127.0.0.1',()=>console.log('http://127.0.0.1:8766'));
