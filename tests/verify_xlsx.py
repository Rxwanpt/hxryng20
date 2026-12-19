import subprocess
import tempfile
import zipfile
import xml.etree.ElementTree as ET
import os

JS_SNIPPET = """
const baseDir = '/Users/tuelinh/.gemini/antigravity/scratch/he-thong-quan-ly-kho';
load(baseDir + '/src/utils.js');
load(baseDir + '/src/storage.js');
load(baseDir + '/src/sample-data.js');
load(baseDir + '/src/inventory-engine.js');
load(baseDir + '/src/xlsx-engine.js');
const sample = KhoStorage.normalizeState(KhoSampleData.create());
const nxt = KhoEngine.computeNXTReport(sample, {
  fromDate: KhoUtils.firstDayOfMonthISO(),
  toDate: KhoUtils.todayISO(),
  warehouseId: 'ALL',
  includeTransfers: true
});
const bytes = KhoXlsx.buildNXTWorkbookBytes(nxt, { warehouseName: 'Tất cả các kho' });
let hex = '';
for (let i = 0; i < bytes.length; i++) {
  hex += bytes[i].toString(16).padStart(2, '0');
}
print(hex);
"""

with tempfile.NamedTemporaryFile('w', suffix='.js', delete=False) as f:
    f.write(JS_SNIPPET)
    js_path = f.name

try:
    res = subprocess.run(
        ['/System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc', js_path],
        check=True, capture_output=True, text=True
    )
    raw_bytes = bytes.fromhex(res.stdout.strip())
    xlsx_path = '/tmp/test_nxt_report.xlsx'
    with open(xlsx_path, 'wb') as xf:
        xf.write(raw_bytes)

    with zipfile.ZipFile(xlsx_path, 'r') as zf:
        bad = zf.testzip()
        assert bad is None, f"CRC error in {bad}"
        names = zf.namelist()
        print("ZIP entries:", names)
        for name in names:
            if name.endswith('.xml') or name.endswith('.rels'):
                ET.fromstring(zf.read(name))
        sheet_xml = ET.fromstring(zf.read('xl/worksheets/sheet1.xml'))
        ns = {'m': 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'}
        merges = [m.attrib['ref'] for m in sheet_xml.findall('.//m:mergeCell', ns)]
        print("Merged cells:", merges)
        expected = {'A5:A6', 'B5:B6', 'C5:C6', 'D5:D6', 'E5:E6', 'F5:G5', 'H5:I5', 'J5:K5', 'L5:N5'}
        assert expected.issubset(set(merges)), f"Missing 2-tier merges: {expected - set(merges)}"

        # Also test that a STORED xlsx built with sharedStrings.xml parses properly in JSC
        test_shared = '/tmp/test_shared_strings.xlsx'
        with zipfile.ZipFile(test_shared, 'w', compression=zipfile.ZIP_STORED) as sz:
            sz.writestr('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/></Types>')
            sz.writestr('_rels/.rels', '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>')
            sz.writestr('xl/workbook.xml', '<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="S1" sheetId="1" r:id="rId1"/></sheets></workbook>')
            sz.writestr('xl/_rels/workbook.xml.rels', '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>')
            sz.writestr('xl/sharedStrings.xml', '<?xml version="1.0" encoding="UTF-8"?><sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><si><t>Mã hàng</t></si><si><r><t>Tên </t></r><r><t>hàng</t></r></si><si><t>VT-NEW-99</t></si><si><t>Bạc đạn SKF</t></si></sst>')
            sz.writestr('xl/worksheets/sheet1.xml', '<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData><row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="inlineStr"><is><t>ĐVT</t></is></c></row><row r="2"><c r="A2" t="s"><v>2</v></c><c r="B2" t="s"><v>3</v></c><c r="C2" t="inlineStr"><is><t>Cái</t></is></c><c r="D2"/></row></sheetData></worksheet>')

    with open(test_shared, 'rb') as tf:
        shared_hex = tf.read().hex()

    with tempfile.NamedTemporaryFile('w', suffix='.js', delete=False) as jf:
        jf.write(f"""
const baseDir = '/Users/tuelinh/.gemini/antigravity/scratch/he-thong-quan-ly-kho';
load(baseDir + '/src/utils.js');
load(baseDir + '/src/xlsx-engine.js');
const hex = '{shared_hex}';
const bytes = new Uint8Array(hex.length / 2);
for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(hex.substr(i * 2, 2), 16);
let ok = false;
KhoXlsx.parseXlsxBuffer(bytes.buffer).then(rows => {{
  if (rows.length !== 2) throw new Error('Expected 2 rows, got ' + rows.length);
  if (rows[0][0] !== 'Mã hàng' || rows[0][1] !== 'Tên hàng' || rows[0][2] !== 'ĐVT') throw new Error('Bad headers: ' + JSON.stringify(rows[0]));
  if (rows[1][0] !== 'VT-NEW-99' || rows[1][1] !== 'Bạc đạn SKF') throw new Error('Bad data row: ' + JSON.stringify(rows[1]));
  ok = true;
}});
if (typeof drainMicrotasks === 'function') drainMicrotasks();
if (!ok) quit(1);
print('SHARED STRINGS + INLINE STR + SELF-CLOSING CELL PARSE PASSED!');
""")
        js_shared_path = jf.name

    res2 = subprocess.run(
        ['/System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc', js_shared_path],
        check=True, capture_output=True, text=True
    )
    print(res2.stdout.strip())
    os.unlink(js_shared_path)
    print("XLSX OOXML VERIFICATION PASSED!")
finally:
    if os.path.exists(js_path):
        os.unlink(js_path)
