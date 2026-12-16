// Regenerate the embedded default dataset after updating the downloadable workbook.
const fs = require('node:fs/promises');
const path = require('node:path');
const ExcelJS = require('../vendor/exceljs.min.js');
const root = path.resolve(__dirname, '..');

async function prepare() {
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(await fs.readFile(path.join(root, 'data/供应商推荐库.xlsx')));
  const tables = {};
  for (const sheet of book.worksheets) {
    let rows;
    sheet.eachRow(row => {
      const values = Array.from({length: row.cellCount}, (_, i) => row.getCell(i + 1).text.trim());
      if (!rows && values.includes('供应商编码')) rows = [];
      if (rows) rows.push(values);
    });
    if (rows) tables[sheet.name] = rows;
  }
  const htmlPath = path.join(root, 'recommend.html');
  const html = await fs.readFile(htmlPath, 'utf8');
  const pattern = /(<script id="default-library" type="application\/json">)[\s\S]*?(<\/script>)/;
  if (!pattern.test(html)) throw Error('缺少默认库位置');
  const json = JSON.stringify(tables).replace(/</g, '\\u003c');
  const review = book.getWorksheet('品类审阅');
  const examples = [];
  review?.eachRow((row,i) => {
    if (i > 4) examples.push([row.getCell(1).text, row.getCell(5).text]);
  });
  const examplePattern = /(<script id="purchase-examples" type="application\/json">)[\s\S]*?(<\/script>)/;
  if (!examplePattern.test(html)) throw Error('缺少采购场景位置');
  const updated = html.replace(pattern, (_, open, close) => open + json + close);
  const samples = JSON.stringify(examples).replace(/</g, '\\u003c');
  await fs.writeFile(htmlPath, examples.length ? updated.replace(examplePattern, (_, open, close) => open + samples + close) : updated);

}

prepare().catch(error => { console.error(error); process.exitCode = 1; });
