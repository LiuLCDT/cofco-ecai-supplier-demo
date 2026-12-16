// Regenerate the embedded default dataset after updating the downloadable workbook.
const fs = require('node:fs/promises');
const path = require('node:path');
const ExcelJS=require('../vendor/exceljs.min.js');
const JSZip=require('../vendor/jszip.min.js');
const readTables = require('../library.js');
const root = path.resolve(__dirname, '..');

async function prepare() {
  const tables=await readTables(ExcelJS,JSZip,await fs.readFile(path.join(root,'data/供应商推荐库.xlsx')));
  const htmlPath = path.join(root, 'recommend.html');
  const html = await fs.readFile(htmlPath, 'utf8');
  const pattern = /(<script id="default-library" type="application\/json">)[\s\S]*?(<\/script>)/;
  if (!pattern.test(html)) throw Error('缺少默认库位置');
  const json = JSON.stringify(tables).replace(/</g, '\\u003c');
  const updated = html.replace(pattern, (_, open, close) => open + json + close);
  await fs.writeFile(htmlPath, updated);

}

prepare().catch(error => { console.error(error); process.exitCode = 1; });
