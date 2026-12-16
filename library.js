'use strict';
// Some workbook producers prefix even the default Open XML names. ExcelJS
// expects the conventional unprefixed spelling in these package-level files.
async function readLibraryTables(ExcelJS,JSZip,buffer){
  const zip=await JSZip.loadAsync(buffer);
  let normalized=false;
  for(const [file,root] of Object.entries({
    'xl/sharedStrings.xml':'sst','xl/_rels/workbook.xml.rels':'Relationships','[Content_Types].xml':'Types'
  })){
    const part=zip.file(file);
    if(!part)continue;
    const xml=await part.async('string');
    const prefix=xml.match(new RegExp('<([a-zA-Z_][\\w.-]*):'+root+'[\\s/>]'))?.[1];
    if(!prefix)continue;
    const safe=prefix.replace(/\./g,'\\.');
    zip.file(file,xml.replace(new RegExp('(<\\/?|xmlns:)'+safe+':','g'),'$1').replace('xmlns:'+prefix+'=','xmlns='));
    normalized=true;
  }
  const book=new ExcelJS.Workbook();
  await book.xlsx.load(normalized?await zip.generateAsync({type:'uint8array'}):buffer);
  const tables={};
  for(const sheet of book.worksheets){
    let rows;
    sheet.eachRow(row=>{
      const values=Array.from({length:row.cellCount},(_,i)=>{
        const cell=row.getCell(i+1);
        return cell.value instanceof Date ? cell.value.toISOString().slice(0,10) : cell.text.trim();
      });
      if(!rows && values.includes('供应商编码'))rows=[];
      if(rows)rows.push(values);
    });
    if(rows)tables[sheet.name]=rows;
  }
  return tables;
}
if(typeof module!=='undefined' && module.exports)module.exports=readLibraryTables;
