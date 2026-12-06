const encode = value => new TextEncoder().encode(value);
const cellText = value => typeof value === 'object' && value !== null ? JSON.stringify(value) : String(value ?? '');
const xml = value => cellText(value).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g, '').replace(/[&<>]/g, char => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;' })[char]);
const safeCsv = value => {
  const text = cellText(value);
  return '"' + (/^[\s\uFEFF]*[=+@-]|^[\t\r\n]/.test(text) ? "'" : "") + text.replaceAll('"','""') + '"';
};
export function rowsFor(records) {
  const columns = [...new Set(records.flatMap(Object.keys))];
  return [columns, ...records.map(record => columns.map(key => record[key]))];
}
export const csv = records => '\uFEFF' + rowsFor(records).map(row => row.map(safeCsv).join(',')).join('\r\n');

function header(length, values) {
  const bytes = new Uint8Array(length);
  const view = new DataView(bytes.buffer);
  for (const [offset, value, size] of values) view['setUint' + size](offset, value, true);
  return bytes;
}
function crc32(bytes) {
  let crc = -1;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ -1) >>> 0;
}
function zip(files) {
  const parts = [], directory = [];
  let offset = 0, centralSize = 0;
  for (const [path, content] of Object.entries(files)) {
    const name = encode(path), bytes = encode(content), size = bytes.length, crc = crc32(bytes);
    const local = header(30, [[0,0x04034b50,32],[4,20,16],[12,33,16],[14,crc,32],[18,size,32],[22,size,32],[26,name.length,16]]);
    const central = header(46, [[0,0x02014b50,32],[4,20,16],[6,20,16],[14,33,16],[16,crc,32],[20,size,32],[24,size,32],[28,name.length,16],[42,offset,32]]);
    parts.push(local,name,bytes);
    directory.push(central,name);
    offset += local.length + name.length + size;
    centralSize += central.length + name.length;
  }
  const count = Object.keys(files).length;
  return new Blob([...parts,...directory,header(22,[[0,0x06054b50,32],[8,count,16],[10,count,16],[12,centralSize,32],[16,offset,32]])], { type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}
export function workbook(records) {
  const sheet = rowsFor(records).map(row => '<row>' + row.map(value => '<c t="inlineStr"><is><t xml:space="preserve">' + xml(value) + '</t></is></c>').join('') + '</row>').join('');
  const ns = 'http://schemas.openxmlformats.org/';
  const spreadsheet = ns + 'spreadsheetml/2006/main';
  const rel = ns + 'officeDocument/2006/relationships';
  const relationships = (type, target) => '<Relationships xmlns="' + ns + 'package/2006/relationships"><Relationship Id="rId1" Type="' + rel + '/' + type + '" Target="' + target + '"/></Relationships>';
  return zip({
    '[Content_Types].xml': '<Types xmlns="' + ns + 'package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
    '_rels/.rels': relationships('officeDocument','xl/workbook.xml'),
    'xl/workbook.xml': '<workbook xmlns="' + spreadsheet + '" xmlns:r="' + rel + '"><sheets><sheet name="Radar" sheetId="1" r:id="rId1"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels': relationships('worksheet','worksheets/sheet1.xml'),
    'xl/worksheets/sheet1.xml': '<worksheet xmlns="' + spreadsheet + '"><sheetData>' + sheet + '</sheetData></worksheet>'
  });
}
export function download(records, format, name) {
  const blob = format === 'xlsx' ? workbook(records) : new Blob([format === 'csv' ? csv(records) : JSON.stringify(records,null,2)], {type:format === 'csv' ? 'text/csv;charset=utf-8' : 'application/json'});
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name + '.' + format;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
