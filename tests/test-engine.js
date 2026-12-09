// Comprehensive automated verification suite for Kho ERP (macOS JavaScriptCore `jsc`)
function assert(cond, msg) {
  if (!cond) {
    throw new Error('ASSERTION FAILED: ' + msg);
  }
}

function assertEq(actual, expected, msg) {
  if (Math.abs((Number(actual) || 0) - (Number(expected) || 0)) > 1e-4 && actual !== expected) {
    throw new Error(`ASSERTION FAILED [${msg}]: expected=${expected}, actual=${actual}`);
  }
}

const baseDir = '/Users/tuelinh/.gemini/antigravity/scratch/he-thong-quan-ly-kho';
load(baseDir + '/src/utils.js');
load(baseDir + '/src/storage.js');
load(baseDir + '/src/sample-data.js');
load(baseDir + '/src/inventory-engine.js');
load(baseDir + '/src/xlsx-engine.js');
load(baseDir + '/src/print-templates.js');
load(baseDir + '/src/icons.js');

// Stub minimal browser globals to syntax-load & verify all UI view modules too
const noop = function () {};
const dummyEl = {
  innerHTML: '', textContent: '', style: {}, classList: { add: noop, remove: noop, toggle: noop, contains: () => false },
  querySelector: () => null, querySelectorAll: () => [], addEventListener: noop, appendChild: noop, removeChild: noop,
  focus: noop, setAttribute: noop, getAttribute: () => '',
};
globalThis.window = globalThis;
globalThis.document = {
  getElementById: () => dummyEl,
  querySelector: () => dummyEl,
  querySelectorAll: () => [],
  createElement: () => Object.assign({}, dummyEl),
  addEventListener: noop,
  removeEventListener: noop,
  body: Object.assign({}, dummyEl),
  head: Object.assign({}, dummyEl),
};

load(baseDir + '/src/ui-components.js');
load(baseDir + '/src/views-dashboard.js');
load(baseDir + '/src/views-master.js');
load(baseDir + '/src/views-documents.js');
load(baseDir + '/src/views-reports.js');
load(baseDir + '/src/app.js');

// Verify all global modules attached cleanly
assert(typeof KhoUtils === 'object', 'KhoUtils loaded');
assert(typeof KhoStorage === 'object', 'KhoStorage loaded');
assert(typeof KhoSampleData === 'object', 'KhoSampleData loaded');
assert(typeof KhoEngine === 'object', 'KhoEngine loaded');
assert(typeof KhoXlsx === 'object', 'KhoXlsx loaded');
assert(typeof KhoPrint === 'object', 'KhoPrint loaded');
assert(typeof KhoIcons === 'object', 'KhoIcons loaded');
assert(typeof KhoUI === 'object', 'KhoUI loaded');
assert(typeof KhoViewDashboard === 'object', 'KhoViewDashboard loaded');
assert(typeof KhoViewMaster === 'object', 'KhoViewMaster loaded');
assert(typeof KhoViewDocs === 'object', 'KhoViewDocs loaded');
assert(typeof KhoViewReports === 'object', 'KhoViewReports loaded');

// 1. Test Utils formatting & Vietnamese words
assertEq(KhoUtils.formatMoney(1000000), '1.000.000', 'formatMoney 1.000.000');
assertEq(KhoUtils.formatQty(2.5), '2,5', 'formatQty 2,5');
assertEq(KhoUtils.parseNumber('1.250.000'), 1250000, 'parseNumber VN money');
assertEq(KhoUtils.parseNumber('12,5'), 12.5, 'parseNumber VN decimal');
assert(KhoUtils.numberToVietnameseWords(1500000).toLowerCase().includes('một triệu năm trăm nghìn đồng'), 'Vietnamese words');

// 2. Test Sample Data & Ledger Replay
const sample = KhoStorage.normalizeState(KhoSampleData.create());
const ledger = KhoEngine.replayLedger(sample);
assert(ledger.negativeViolation === null, 'Sample data must have zero negative violations');

const loc01 = KhoEngine.getStockInfo(ledger, 'wh_tong', 'pr_loc01');
assertEq(loc01.qty, 12, 'VT-LOC-01 closing qty');
assertEq(loc01.avgCost, 280000, 'VT-LOC-01 BQGQ avgCost');
assertEq(loc01.value, 3360000, 'VT-LOC-01 closing value');

const mo05 = KhoEngine.getStockInfo(ledger, 'wh_dau', 'pr_mo05');
assertEq(mo05.qty, 3, 'VT-MO-05 closing qty at exact minStock=3 boundary');
assertEq(mo05.avgCost, 310000, 'VT-MO-05 BQGQ avgCost');

// Verify minStock=3 alert rules: >=3 SAFE, 2 LOW, <=1 CRITICAL
const sampleProdMo = sample.products.find(p => p.id === 'pr_mo05');
assertEq(sampleProdMo.minStock, 3, 'Default minStock is 3');
assertEq(KhoEngine.evaluateAlertStatus(sampleProdMo, 3).code, 'SAFE', 'qty 3 is SAFE');
assertEq(KhoEngine.evaluateAlertStatus(sampleProdMo, 2).code, 'LOW', 'qty 2 is LOW');
assertEq(KhoEngine.evaluateAlertStatus(sampleProdMo, 1).code, 'CRITICAL', 'qty 1 is CRITICAL');
assertEq(KhoEngine.evaluateAlertStatus(sampleProdMo, 0).code, 'CRITICAL', 'qty 0 is CRITICAL');

// Verify schema v1 -> v2 threshold migration
const migrated = KhoStorage.normalizeState({
  schemaVersion: 1,
  products: [{ id: 'p1', sku: 'S1', minStock: 5, warningStock: 2, criticalStock: 1 }],
  warehouses: [],
  partners: [],
  documents: [],
});
assertEq(migrated.products[0].minStock, 3, 'v1 default minStock=5 migrates to 3');

// 3. Test strict block on PX > current stock
const badPX = {
  id: 'doc_bad_px',
  type: 'PX',
  docNo: 'PX-TEST-001',
  docDate: KhoUtils.todayISO(),
  warehouseId: 'wh_vattu',
  receiverId: 'pt_rec1',
  reason: 'Test',
  status: 'DRAFT',
  lines: [{ id: 'x1', productId: 'pr_bugi03', qty: 5, unitPrice: 160000 }],
};
assert(!KhoEngine.validateDocumentMutation(sample, badPX, 'APPROVED').ok, 'Must block PX exceeding stock');

// 4. Test Internal Transfer (CK) invariance on company-wide qty and value
const beforeTotalQty = Object.keys(ledger.byProduct).reduce((s, k) => s + ledger.byProduct[k].qty, 0);
const beforeTotalVal = Object.keys(ledger.byProduct).reduce((s, k) => s + ledger.byProduct[k].value, 0);

const ckDoc = {
  id: 'doc_ck_test',
  type: 'CK',
  docNo: 'CK-TEST-001',
  docDate: KhoUtils.todayISO(),
  fromWarehouseId: 'wh_tong',
  toWarehouseId: 'wh_dau',
  status: 'DRAFT',
  lines: [{ id: 'ckl1', productId: 'pr_loc01', qty: 4, unitPrice: 0 }],
};
const ckCheck = KhoEngine.validateDocumentMutation(sample, ckDoc, 'APPROVED');
assert(ckCheck.ok, 'Valid CK must pass validation');
const ckApproved = KhoEngine.prepareDocBeforeApprove(sample, ckDoc);
const afterCKState = Object.assign({}, sample, { documents: sample.documents.concat([ckApproved]) });
const afterCKLedger = KhoEngine.replayLedger(afterCKState);
const afterTotalQty = Object.keys(afterCKLedger.byProduct).reduce((s, k) => s + afterCKLedger.byProduct[k].qty, 0);
const afterTotalVal = Object.keys(afterCKLedger.byProduct).reduce((s, k) => s + afterCKLedger.byProduct[k].value, 0);
assertEq(afterTotalQty, beforeTotalQty, 'CK preserves company total qty');
assertEq(afterTotalVal, beforeTotalVal, 'CK preserves company total value');
assertEq(KhoEngine.getStockInfo(afterCKLedger, 'wh_tong', 'pr_loc01').qty, 8, 'CK deducted source warehouse');
assertEq(KhoEngine.getStockInfo(afterCKLedger, 'wh_dau', 'pr_loc01').qty, 4, 'CK credited target warehouse');

// 5. Test Manual Price Override on PX + Cancellation restoring exact stock
const manualPX = {
  id: 'doc_px_manual',
  type: 'PX',
  docNo: 'PX-TEST-MAN',
  docDate: KhoUtils.todayISO(),
  warehouseId: 'wh_tong',
  receiverId: 'pt_rec3',
  reason: 'Xuất bán',
  status: 'DRAFT',
  lines: [{ id: 'm1', productId: 'pr_loc01', qty: 2, unitPrice: 350000, manualPrice: true }],
};
assert(KhoEngine.validateDocumentMutation(afterCKState, manualPX, 'APPROVED').ok, 'Manual price PX valid');
const manualPXApproved = KhoEngine.prepareDocBeforeApprove(afterCKState, manualPX);
assertEq(manualPXApproved.lines[0].unitPrice, 350000, 'Manual price preserved on PX approval');
const afterManualState = Object.assign({}, afterCKState, { documents: afterCKState.documents.concat([manualPXApproved]) });
const afterManualLedger = KhoEngine.replayLedger(afterManualState);
assertEq(KhoEngine.getStockInfo(afterManualLedger, 'wh_tong', 'pr_loc01').qty, 6, 'Manual PX qty deducted');

// Cancel manualPX -> stock returns to 8
assert(KhoEngine.validateDocumentMutation(afterManualState, manualPXApproved, 'CANCELLED').ok, 'Can cancel PX');
const cancelledDocs = afterManualState.documents.map(d => d.id === manualPXApproved.id ? Object.assign({}, d, { status: 'CANCELLED' }) : d);
const afterCancelLedger = KhoEngine.replayLedger(Object.assign({}, afterManualState, { documents: cancelledDocs }));
assertEq(KhoEngine.getStockInfo(afterCancelLedger, 'wh_tong', 'pr_loc01').qty, 8, 'Cancelled PX restored stock');

// 6. Test Stocktake (KK) surplus & deficit
const kkDoc = {
  id: 'doc_kk_test',
  type: 'KK',
  docNo: 'KK-TEST-001',
  docDate: KhoUtils.todayISO(),
  warehouseId: 'wh_vattu',
  status: 'DRAFT',
  lines: [{ id: 'kkl1', productId: 'pr_bugi03', systemQty: 1, actualQty: 3, unitPrice: 160000 }],
};
assert(KhoEngine.validateDocumentMutation(sample, kkDoc, 'APPROVED').ok, 'KK validation ok');
const kkApproved = KhoEngine.prepareDocBeforeApprove(sample, kkDoc);
assertEq(kkApproved.lines[0].diffQty, 2, 'KK diffQty = +2');
assert(kkApproved.adjustmentDocNo && kkApproved.adjustmentDocNo.startsWith('DC-'), 'KK generates DC adjustment number');

// 7. Test strict block on cancelling PN when stock was consumed
const firstPN = sample.documents.find(d => d.id === 'doc_pn_prev1');
assert(!KhoEngine.validateDocumentMutation(sample, firstPN, 'CANCELLED').ok, 'Must block cancelling PN whose stock was consumed');

// 8. Test Print Templates for all 4 document types
['PN', 'PX', 'CK', 'KK'].forEach(function (t) {
  const doc = sample.documents.find(d => d.type === t);
  const htmlA4 = KhoPrint.renderDocumentHTML(doc, sample, 'A4');
  const htmlA5 = KhoPrint.renderDocumentHTML(doc, sample, 'A5');
  assert(htmlA4.includes(doc.docNo) && htmlA4.includes('print-a4'), `Print A4 works for ${t}`);
  assert(htmlA5.includes(doc.docNo) && htmlA5.includes('print-a5'), `Print A5 works for ${t}`);
});

// 9. Test JSON Backup & Restore roundtrip
const backupObj = KhoStorage.buildBackupPayload(sample);
const restored = KhoStorage.parseBackupPayload(JSON.stringify(backupObj));
assertEq(restored.products.length, sample.products.length, 'JSON backup restore product count');
assertEq(restored.documents.length, sample.documents.length, 'JSON backup restore doc count');

// 10. Test N-X-T report & XLSX roundtrip
const nxtAll = KhoEngine.computeNXTReport(sample, {
  fromDate: KhoUtils.firstDayOfMonthISO(),
  toDate: KhoUtils.todayISO(),
  warehouseId: 'ALL',
  includeTransfers: true,
});
assertEq(nxtAll.rows.length, 8, 'NXT All row count');
nxtAll.rows.forEach(function (r) {
  assertEq(r.closeQty, r.openQty + r.inQty - r.outQty, 'NXT equation for ' + r.product.sku);
});
const templateBytes = KhoXlsx.buildImportTemplateBytes(sample.warehouses);
let asyncDone = false;
KhoXlsx.parseXlsxBuffer(templateBytes.buffer).then(function (parsedRows) {
  assertEq(parsedRows.length, 3, 'Parsed template XLSX row count');
  const mapped = KhoXlsx.mapProductImportRows(parsedRows, sample.products, sample.warehouses);
  assertEq(mapped.length, 2, 'Mapped import items');
  asyncDone = true;
}).catch(function (err) {
  print('ASYNC ERROR: ' + err.message);
  quit(1);
});

// 11. Test inline auto-create product on PN & global settings defaultMinStock
const emptyState = KhoStorage.normalizeState({
  settings: { defaultMinStock: 3 },
  warehouses: [{ id: 'wh_chinh', code: 'KHO-CHINH', name: 'Kho chính' }],
  products: [],
  partners: [],
  documents: [],
});
const matRes = KhoViewDocs.materializePNProducts(emptyState, [
  { id: 'n1', productId: '', sku: 'NEW-01', name: 'Ốc vít M6', unit: 'Hộp', qty: 5, unitPrice: 45000, locationText: 'Kệ A - Hộp 1' },
  { id: 'n2', productId: '', sku: '', name: 'Keo dán sắt', unit: 'Tuýp', qty: 2, unitPrice: 15000, locationText: '' },
], 'wh_chinh');
assertEq(emptyState.products.length, 2, 'Auto-created 2 products from PN');
assertEq(emptyState.products[0].sku, 'NEW-01', 'First auto-created SKU');
assertEq(emptyState.products[0].locationShelf, 'Kệ A', 'Split shelf');
assertEq(emptyState.products[0].locationBox, 'Hộp 1', 'Split box');
assertEq(emptyState.products[1].sku, 'MH-001', 'Auto-generated SKU when blank');
assertEq(matRes.lines[0].productId, emptyState.products[0].id, 'Linked productId 1');
assertEq(matRes.lines[1].productId, emptyState.products[1].id, 'Linked productId 2');
assertEq(KhoEngine.evaluateAlertStatus(emptyState.products[0], 3, { defaultMinStock: 3 }).code, 'SAFE', 'Global minStock 3 SAFE');
assertEq(KhoEngine.evaluateAlertStatus(emptyState.products[0], 3, { defaultMinStock: 5 }).code, 'WATCH', 'Global minStock 5 WATCH');

// 12. Test Opening Balance table (DK) -> Ledger, NXT Tồn đầu, StockCard, and Negative Stock block
const obState = KhoStorage.normalizeState({
  settings: { defaultMinStock: 3, currentOperator: 'Thủ kho' },
  warehouses: [{ id: 'wh_chinh', code: 'KHO-CHINH', name: 'Kho chính' }],
  products: [
    { id: 'p_a', sku: 'A-01', name: 'Hàng A', unit: 'Cái', defaultWarehouseId: 'wh_chinh', refImportPrice: 0 },
    { id: 'p_b', sku: 'B-01', name: 'Hàng B', unit: 'Hộp', defaultWarehouseId: 'wh_chinh', refImportPrice: 50000 },
  ],
  partners: [],
  documents: [],
});
const obApply1 = KhoViewMaster.applyOpeningBalances(obState, 'wh_chinh', '2026-12-01', {
  p_a: { qty: 10, unitPrice: 20000, note: 'Đầu kỳ A' },
  p_b: { qty: 0, unitPrice: 50000, note: '' },
});
assert(obApply1.ok, 'Apply opening balances ok');
assertEq(obApply1.count, 1, 'Only qty > 0 saved into DK lines');
assertEq(obApply1.totalValue, 200000, 'Opening balance total value');
assertEq(obState.products[0].refImportPrice, 20000, 'Auto-fills refImportPrice when empty');

obState.documents.push({
  id: 'px_1', type: 'PX', docNo: 'PX-001', docDate: '2026-12-05', status: 'APPROVED',
  warehouseId: 'wh_chinh', receiverId: '', note: '',
  lines: [{ id: 'l1', productId: 'p_a', qty: 4, unitPrice: 20000, total: 80000 }],
});
const nxtOb = KhoEngine.computeNXTReport(obState, { fromDate: '2026-12-01', toDate: '2026-12-31', warehouseId: 'ALL' });
const rowObA = nxtOb.rows.find(function (r) { return r.product.id === 'p_a'; });
assertEq(rowObA.openQty, 10, 'DK on fromDate goes to NXT openQty');
assertEq(rowObA.openValue, 200000, 'DK on fromDate goes to NXT openValue');
assertEq(rowObA.inQty, 0, 'DK does NOT inflate NXT inQty');
assertEq(rowObA.outQty, 4, 'PX in period counted in outQty');
assertEq(rowObA.closeQty, 6, 'NXT closing qty = 10 - 4');

const cardObA = KhoEngine.computeStockCard(obState, 'p_a', { fromDate: '2026-12-01', toDate: '2026-12-31', warehouseId: 'wh_chinh' });
assertEq(cardObA.openingQty, 10, 'StockCard openingQty = 10');
assertEq(cardObA.movements.length, 1, 'StockCard movements only shows PX, not DK');

// Try reducing opening balance below exported qty (4) -> must block!
const obFail = KhoViewMaster.applyOpeningBalances(obState, 'wh_chinh', '2026-12-01', {
  p_a: { qty: 2, unitPrice: 20000, note: '' },
});
assert(!obFail.ok, 'Must block lowering opening balance below exported qty');

if (typeof drainMicrotasks === 'function') drainMicrotasks();
assert(asyncDone, 'XLSX async parse finished');
print('ALL COMPREHENSIVE TESTS PASSED! (NXT closing value = ' + KhoUtils.formatMoney(nxtAll.totals.closeValue) + ' đ)');
