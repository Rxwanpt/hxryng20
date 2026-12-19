/**
 * Phân hệ C, D, E:
 * - Quản lý Phiếu Nhập (PN) đúng thứ tự 10 cột chuẩn
 * - Quản lý Phiếu Xuất (PX) đúng thứ tự 7 cột chuẩn + kiểm tra tồn chặt chẽ + BQGQ / ghi đè thủ công
 * - Chuyển kho nội bộ (CK)
 * - Kiểm kê & Điều chỉnh kho (KK)
 * - Khóa dữ liệu đã duyệt, Hủy phiếu hoàn tồn an toàn & Lịch sử thao tác (Audit Log)
 */
(function (global) {
  'use strict';

  const ViewsDocs = {};
  const TEMP_DRAFT_PREFIX = 'kho_erp_active_draft_';

  function readTempDraft(docType) {
    try {
      if (typeof localStorage === 'undefined') return null;
      const raw = localStorage.getItem(TEMP_DRAFT_PREFIX + docType);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }

  function saveTempDraft(docType, doc) {
    try {
      if (typeof localStorage === 'undefined') return;
      const hasData = !!(doc.note && doc.note.trim()) ||
        !!(doc.warehouseName && doc.warehouseName.trim() && !doc.warehouseId) ||
        !!(doc.supplierName && doc.supplierName.trim() && !doc.supplierId) ||
        !!(doc.receiverName && doc.receiverName.trim() && !doc.receiverId) ||
        (doc.lines || []).some(function (l) {
          return l.productId || (l.sku && l.sku.trim()) || (l.name && l.name.trim()) || (l.altName && l.altName.trim()) || Number(l.unitPrice) > 0;
        });
      if (!hasData) {
        localStorage.removeItem(TEMP_DRAFT_PREFIX + docType);
        return;
      }
      localStorage.setItem(TEMP_DRAFT_PREFIX + docType, JSON.stringify(doc));
    } catch (e) {}
  }

  function clearTempDraft(docType) {
    try {
      if (typeof localStorage !== 'undefined') localStorage.removeItem(TEMP_DRAFT_PREFIX + docType);
    } catch (e) {}
  }

  ViewsDocs.clearAllTempDrafts = function () {
    ['PN', 'PX', 'CK', 'KK'].forEach(clearTempDraft);
  };

  function generateNextAutoSku(products) {
    let maxN = 0;
    (products || []).forEach(function (p) {
      const m = /^MH-(\d+)$/i.exec(String(p.sku || '').trim());
      if (m) {
        const n = parseInt(m[1], 10);
        if (n > maxN) maxN = n;
      }
    });
    return 'MH-' + String(maxN + 1).padStart(3, '0');
  }

  function splitLocationText(locText) {
    const raw = String(locText || '').trim();
    if (!raw || raw === '—') return { shelf: '', box: '' };
    const idx = raw.indexOf('-');
    if (idx === -1) return { shelf: raw, box: '' };
    return {
      shelf: raw.slice(0, idx).trim(),
      box: raw.slice(idx + 1).trim(),
    };
  }

  function materializePNProducts(draftState, lines, docWarehouseId) {
    const defaultWhId = docWarehouseId || (draftState.warehouses[0] && draftState.warehouses[0].id) || '';
    const globalMin = (draftState.settings && draftState.settings.defaultMinStock !== undefined)
      ? Number(draftState.settings.defaultMinStock)
      : 3;
    const defs = KhoEngine.defaultThresholdsForMin(globalMin);
    const createdNames = [];

    const outLines = lines.map(function (ln) {
      if (ln.productId) return ln;
      const typedSku = String(ln.sku || '').trim();
      const typedName = String(ln.name || '').trim();
      const typedAltName = String(ln.altName || '').trim();
      if (!typedSku && !typedName && !typedAltName) return ln;

      // Tìm xem mã này đã có trong danh mục (hoặc vừa được tạo ở dòng trên) chưa
      let existing = null;
      if (typedSku) {
        existing = (draftState.products || []).find(function (p) {
          return String(p.sku || '').trim().toUpperCase() === typedSku.toUpperCase();
        });
      }
      if (!existing && typedName && !typedSku) {
        existing = (draftState.products || []).find(function (p) {
          return String(p.name || '').trim().toLowerCase() === typedName.toLowerCase();
        });
      }
      if (existing) {
        if (typedAltName && !existing.altName) existing.altName = typedAltName;
        return Object.assign({}, ln, { productId: existing.id });
      }

      const finalSku = typedSku || generateNextAutoSku(draftState.products);
      const locParts = splitLocationText(ln.locationText);
      const newProd = {
        id: KhoUtils.uid('pr'),
        sku: finalSku,
        name: typedName || typedAltName || finalSku,
        altName: typedAltName,
        unit: String(ln.unit || '').trim() || 'Cái',
        customThreshold: false,
        minStock: defs.minStock,
        warningStock: defs.warningStock,
        criticalStock: defs.criticalStock,
        defaultWarehouseId: ln.warehouseId || defaultWhId,
        locationShelf: locParts.shelf,
        locationBox: locParts.box,
        locationNote: '',
        refImportPrice: Math.max(0, Math.round(Number(ln.unitPrice) || 0)),
        note: '',
      };
      draftState.products.push(newProd);
      createdNames.push(`${newProd.sku} (${newProd.name})`);
      return Object.assign({}, ln, {
        productId: newProd.id,
        sku: newProd.sku,
        name: newProd.name,
        altName: newProd.altName,
        unit: newProd.unit,
      });
    });

    return { lines: outLines, createdNames: createdNames };
  }

  ViewsDocs.materializePNProducts = materializePNProducts;

  function generateNextWarehouseCode(warehouses) {
    let maxN = 0;
    (warehouses || []).forEach(function (w) {
      const m = /^KHO-(\d+)$/i.exec(String(w.code || '').trim());
      if (m) {
        const n = parseInt(m[1], 10);
        if (n > maxN) maxN = n;
      }
    });
    return 'KHO-' + String(Math.max(maxN + 1, (warehouses || []).length + 1)).padStart(2, '0');
  }

  function generateNextSupplierCode(partners) {
    let maxN = 0;
    (partners || []).forEach(function (p) {
      const m = /^NCC-(\d+)$/i.exec(String(p.code || '').trim());
      if (m) {
        const n = parseInt(m[1], 10);
        if (n > maxN) maxN = n;
      }
    });
    return 'NCC-' + String(maxN + 1).padStart(3, '0');
  }

  /**
   * Tự động nhận diện hoặc tạo mới Kho hàng, Nhà cung cấp và Mặt hàng khi lưu/duyệt Phiếu Nhập.
   */
  function materializePNEntities(draftState, docObj, cleanLines) {
    const createdWarehouses = [];
    const createdSuppliers = [];

    function findOrCreateWarehouse(whId, typedName) {
      const cleanName = String(typedName || '').trim();
      if (whId && !cleanName) {
        const byId = (draftState.warehouses || []).find(function (w) { return w.id === whId; });
        if (byId) return byId.id;
      }
      if (cleanName) {
        const norm = KhoUtils.normalizeText(cleanName);
        const existing = (draftState.warehouses || []).find(function (w) {
          return KhoUtils.normalizeText(w.name) === norm ||
            KhoUtils.normalizeText(w.code) === norm;
        });
        if (existing) return existing.id;

        const newWh = {
          id: KhoUtils.uid('wh'),
          code: generateNextWarehouseCode(draftState.warehouses),
          name: cleanName,
          address: '',
          manager: '',
          note: '',
          active: true,
        };
        draftState.warehouses.push(newWh);
        createdWarehouses.push(newWh.name);
        return newWh.id;
      }
      return whId || '';
    }

    function findOrCreateSupplier(supId, typedName) {
      const cleanName = String(typedName || '').trim();
      if (!cleanName) return supId || '';
      const norm = KhoUtils.normalizeText(cleanName);
      const existing = (draftState.partners || []).find(function (pt) {
        return pt.type === 'SUPPLIER' &&
          (KhoUtils.normalizeText(pt.name) === norm || KhoUtils.normalizeText(pt.code) === norm);
      });
      if (existing) return existing.id;

      const newSup = {
        id: KhoUtils.uid('pt'),
        type: 'SUPPLIER',
        code: generateNextSupplierCode(draftState.partners),
        name: cleanName,
        phone: '',
        departmentOrAddress: '',
        contactPerson: '',
        note: '',
      };
      draftState.partners.push(newSup);
      createdSuppliers.push(newSup.name);
      return newSup.id;
    }

    const resolvedDocWhId = findOrCreateWarehouse(docObj.warehouseId, docObj.warehouseName);
    const resolvedSupId = findOrCreateSupplier(docObj.supplierId, docObj.supplierName);

    const linesWithWh = cleanLines.map(function (ln) {
      const lineWhId = findOrCreateWarehouse(ln.warehouseId, ln.warehouseName) || resolvedDocWhId;
      const cleaned = Object.assign({}, ln, { warehouseId: lineWhId });
      delete cleaned.warehouseName;
      return cleaned;
    });

    const prodMat = materializePNProducts(draftState, linesWithWh, resolvedDocWhId);
    const resolvedDoc = Object.assign({}, docObj, {
      warehouseId: resolvedDocWhId,
      supplierId: resolvedSupId,
      lines: prodMat.lines,
    });
    delete resolvedDoc.warehouseName;
    delete resolvedDoc.supplierName;

    return {
      doc: resolvedDoc,
      lines: prodMat.lines,
      createdNames: prodMat.createdNames,
      createdWarehouses: createdWarehouses,
      createdSuppliers: createdSuppliers,
    };
  }

  ViewsDocs.materializePNEntities = materializePNEntities;

  function generateNextReceiverCode(partners) {
    let maxN = 0;
    (partners || []).forEach(function (p) {
      const m = /^BP-(\d+)$/i.exec(String(p.code || '').trim());
      if (m) {
        const n = parseInt(m[1], 10);
        if (n > maxN) maxN = n;
      }
    });
    return 'BP-' + String(maxN + 1).padStart(3, '0');
  }

  function materializePXEntities(draftState, docObj) {
    const createdReceivers = [];
    const cleanName = String(docObj.receiverName || '').trim();
    let resolvedRecId = docObj.receiverId || '';

    if (cleanName) {
      const norm = KhoUtils.normalizeText(cleanName);
      const existing = (draftState.partners || []).find(function (pt) {
        return pt.type === 'RECEIVER' &&
          (KhoUtils.normalizeText(pt.name) === norm || KhoUtils.normalizeText(pt.code) === norm);
      });
      if (existing) {
        resolvedRecId = existing.id;
      } else {
        const newRec = {
          id: KhoUtils.uid('pt'),
          type: 'RECEIVER',
          code: generateNextReceiverCode(draftState.partners),
          name: cleanName,
          phone: '',
          departmentOrAddress: '',
          contactPerson: '',
          note: '',
        };
        draftState.partners.push(newRec);
        createdReceivers.push(newRec.name);
        resolvedRecId = newRec.id;
      }
    }

    const resolvedDoc = Object.assign({}, docObj, { receiverId: resolvedRecId });
    delete resolvedDoc.receiverName;
    return { doc: resolvedDoc, createdReceivers: createdReceivers };
  }

  ViewsDocs.materializePXEntities = materializePXEntities;

  const DOC_META = {
    PN: { title: 'Quản lý Phiếu Nhập (PN)', singular: 'Phiếu Nhập', prefix: 'PN', icon: 'arrowDownLeft' },
    PX: { title: 'Quản lý Phiếu Xuất (PX)', singular: 'Phiếu Xuất', prefix: 'PX', icon: 'arrowUpRight' },
    CK: { title: 'Chuyển kho nội bộ (CK)', singular: 'Phiếu Chuyển Kho', prefix: 'CK', icon: 'repeat' },
    KK: { title: 'Kiểm kê & Điều chỉnh kho (KK)', singular: 'Phiếu Kiểm Kê', prefix: 'KK', icon: 'clipboardCheck' },
  };

  function statusBadgeHTML(status) {
    if (status === 'APPROVED') return `<span class="badge badge-success">${KhoIcons.svg('lock', 11)} Đã duyệt</span>`;
    if (status === 'CANCELLED') return '<span class="badge badge-danger">Đã hủy</span>';
    return '<span class="badge badge-neutral">Nháp</span>';
  }

  ViewsDocs.renderOps = function (container, ctx) {
    const uiState = ctx.viewState.ops || (ctx.viewState.ops = { tab: 'CK' });
    const tab = uiState.tab === 'KK' ? 'KK' : 'CK';
    container.innerHTML = `
      <div class="subtabs" id="ops-subtabs">
        <button class="subtab-btn ${tab === 'CK' ? 'active' : ''}" data-otab="CK">Chuyển kho nội bộ</button>
        <button class="subtab-btn ${tab === 'KK' ? 'active' : ''}" data-otab="KK">Kiểm kê &amp; Điều chỉnh</button>
      </div>
      <div id="ops-tab-body"></div>`;
    container.querySelectorAll('#ops-subtabs [data-otab]').forEach(function (btn) {
      btn.onclick = function () {
        uiState.tab = btn.getAttribute('data-otab');
        ctx.rerender();
      };
    });
    ViewsDocs.render(container.querySelector('#ops-tab-body'), ctx, tab);
  };

  ViewsDocs.render = function (container, ctx, mode) {
    if (mode === 'audit') {
      renderAuditLogs(container, ctx);
      return;
    }

    const state = ctx.state;
    const e = KhoUtils.escapeHTML;
    const meta = DOC_META[mode] || DOC_META.PN;
    const uiKey = 'doc_' + mode;
    const uiState = ctx.viewState[uiKey] || (ctx.viewState[uiKey] = {
      status: 'ALL',
      warehouseId: 'ALL',
      search: '',
      page: 1,
    });

    const warehousesById = {};
    (state.warehouses || []).forEach(function (w) { warehousesById[w.id] = w; });
    const partnersById = {};
    (state.partners || []).forEach(function (pt) { partnersById[pt.id] = pt; });

    const allOfType = (state.documents || []).filter(function (d) { return d.type === mode; });
    const searchNorm = KhoUtils.normalizeText(uiState.search || '');

    const filtered = allOfType
      .filter(function (d) {
        if (uiState.status !== 'ALL' && d.status !== uiState.status) return false;
        if (uiState.warehouseId !== 'ALL') {
          if (mode === 'CK') {
            if (d.fromWarehouseId !== uiState.warehouseId && d.toWarehouseId !== uiState.warehouseId) return false;
          } else if (mode === 'PN') {
            const matchHeader = d.warehouseId === uiState.warehouseId;
            const matchLine = (d.lines || []).some(function (l) { return (l.warehouseId || d.warehouseId) === uiState.warehouseId; });
            if (!matchHeader && !matchLine) return false;
          } else {
            if (d.warehouseId !== uiState.warehouseId) return false;
          }
        }
        if (searchNorm) {
          const pName = d.supplierId ? ((partnersById[d.supplierId] || {}).name || '') : ((partnersById[d.receiverId] || {}).name || '');
          const hay = KhoUtils.normalizeText(`${d.docNo} ${d.note || ''} ${pName} ${d.reason || ''} ${d.adjustmentDocNo || ''}`);
          if (!hay.includes(searchNorm)) return false;
        }
        return true;
      })
      .sort(function (a, b) {
        const ka = String(a.docDate || '') + String(a.createdAt || '');
        const kb = String(b.docDate || '') + String(b.createdAt || '');
        return kb.localeCompare(ka);
      });

    const cntDraft = allOfType.filter(function (d) { return d.status === 'DRAFT'; }).length;
    const cntApproved = allOfType.filter(function (d) { return d.status === 'APPROVED'; }).length;
    const cntCancelled = allOfType.filter(function (d) { return d.status === 'CANCELLED'; }).length;

    const whOptions = ['<option value="ALL">Tất cả các kho</option>']
      .concat((state.warehouses || []).map(function (w) {
        return `<option value="${e(w.id)}" ${uiState.warehouseId === w.id ? 'selected' : ''}>${e(w.name)}</option>`;
      }))
      .join('');

    const docPg = KhoUI.paginate(filtered, uiState.page, 30);
    uiState.page = docPg.page;

    function calcDocTotal(doc) {
      return (doc.lines || []).reduce(function (sum, ln) {
        if (doc.type === 'KK') return sum + Math.abs(Number(ln.diffValue) || 0);
        return sum + Math.round((Number(ln.qty) || 0) * (Number(ln.unitPrice) || 0));
      }, 0);
    }

    container.innerHTML = `
      <div class="panel">
        <div class="panel-header">
          <h2 class="panel-title">${KhoIcons.svg(meta.icon, 17)}<span>${e(meta.title)}</span></h2>
          <button class="btn btn-primary btn-sm" id="btn-create-doc">${KhoIcons.svg('plus', 14)} Tạo ${e(meta.singular)} mới</button>
        </div>
        <div class="panel-body">
          <div class="toolbar">
            <div class="filter-pills" id="doc-status-pills">
              <button class="pill-btn ${uiState.status === 'ALL' ? 'active' : ''}" data-st="ALL">Tất cả (${allOfType.length})</button>
              <button class="pill-btn ${uiState.status === 'DRAFT' ? 'active' : ''}" data-st="DRAFT">Nháp (${cntDraft})</button>
              <button class="pill-btn pill-success ${uiState.status === 'APPROVED' ? 'active' : ''}" data-st="APPROVED">Đã duyệt (${cntApproved})</button>
              <button class="pill-btn pill-danger ${uiState.status === 'CANCELLED' ? 'active' : ''}" data-st="CANCELLED">Đã hủy (${cntCancelled})</button>
            </div>
            <div class="toolbar-group">
              <select class="select select-sm" id="doc-wh-filter" style="width:180px">${whOptions}</select>
              <div class="search-wrap">
                ${KhoIcons.svg('search', 14)}
                <input class="input input-sm" id="doc-search" placeholder="Tìm số phiếu, đối tượng, ghi chú..." value="${e(uiState.search)}" style="width:230px" />
              </div>
            </div>
          </div>

          <div class="table-wrap">
            <table class="erp-table">
              <thead>
                <tr>
                  <th>Số phiếu</th>
                  <th>Ngày CT</th>
                  ${mode === 'PN' ? '<th>Nhà cung cấp</th><th>Kho nhập</th>' : ''}
                  ${mode === 'PX' ? '<th>Bộ phận / Người nhận</th><th>Kho xuất</th><th>Lý do xuất</th>' : ''}
                  ${mode === 'CK' ? '<th>Kho xuất → Kho nhận</th>' : ''}
                  ${mode === 'KK' ? '<th>Kho kiểm kê</th><th>Phiếu ĐC</th><th>Người kiểm kê</th>' : ''}
                  <th class="tc">Số dòng</th>
                  <th class="tr">${mode === 'KK' ? 'Giá trị lệch' : 'Tổng tiền'}</th>
                  <th class="tc">Trạng thái</th>
                  <th>Ghi chú</th>
                  <th class="tc" style="width:185px">Thao tác</th>
                </tr>
              </thead>
              <tbody>
                ${filtered.length === 0 ? `
                  <tr><td colspan="${mode === 'CK' ? 8 : mode === 'PN' ? 9 : 10}" class="tc muted" style="padding:26px">Chưa có chứng từ nào khớp điều kiện.</td></tr>
                ` : docPg.items.map(function (d) {
                  const total = calcDocTotal(d);
                  let midCols = '';
                  if (mode === 'PN') {
                    const sup = partnersById[d.supplierId];
                    const wh = warehousesById[d.warehouseId];
                    midCols = `<td>${e(sup ? sup.name : '—')}</td><td>${e(wh ? wh.name : '—')}</td>`;
                  } else if (mode === 'PX') {
                    const rec = partnersById[d.receiverId];
                    const wh = warehousesById[d.warehouseId];
                    midCols = `<td>${e(rec ? rec.name : '—')}</td><td>${e(wh ? wh.name : '—')}</td><td>${e(d.reason || '—')}</td>`;
                  } else if (mode === 'CK') {
                    const fw = warehousesById[d.fromWarehouseId];
                    const tw = warehousesById[d.toWarehouseId];
                    midCols = `<td><strong>${e(fw ? fw.name : '?')}</strong> → <strong>${e(tw ? tw.name : '?')}</strong></td>`;
                  } else if (mode === 'KK') {
                    const wh = warehousesById[d.warehouseId];
                    midCols = `<td>${e(wh ? wh.name : '—')}</td><td class="mono">${e(d.adjustmentDocNo || '—')}</td><td>${e(d.auditor || d.createdBy || '—')}</td>`;
                  }
                  const rowStyle = d.status === 'CANCELLED' ? 'opacity:0.65' : '';
                  return `
                    <tr style="${rowStyle}">
                      <td class="mono fw-700">${e(d.docNo)}</td>
                      <td>${KhoUtils.formatDateVN(d.docDate)}</td>
                      ${midCols}
                      <td class="tc">${(d.lines || []).length}</td>
                      <td class="tr fw-700">${KhoUtils.formatMoney(total)} đ</td>
                      <td class="tc">${statusBadgeHTML(d.status)}</td>
                      <td>
                        <div>${e(d.note || '—')}</div>
                        ${d.cancelReason ? `<div style="font-size:11px;color:#dc2626">Lý do hủy: ${e(d.cancelReason)}</div>` : ''}
                      </td>
                      <td class="tc">
                        <div class="toolbar-group" style="justify-content:center;gap:4px">
                          <button class="btn btn-xs" data-open-doc="${e(d.id)}">${d.status === 'DRAFT' ? KhoIcons.svg('edit', 13) + ' Sửa' : KhoIcons.svg('eye', 13) + ' Xem'}</button>
                          <button class="btn btn-xs" data-print-doc="${e(d.id)}" title="In phiếu A4/A5">${KhoIcons.svg('printer', 13)}</button>
                          ${d.status === 'APPROVED' ? `
                            <button class="btn btn-xs btn-outline-danger" data-cancel-doc="${e(d.id)}" title="Hủy phiếu & hoàn tồn">Hủy phiếu</button>
                          ` : d.status === 'DRAFT' ? `
                            <button class="btn btn-xs btn-outline-danger" data-del-doc="${e(d.id)}" title="Xóa nháp">${KhoIcons.svg('trash', 13)}</button>
                          ` : ''}
                        </div>
                      </td>
                    </tr>`;
                }).join('')}
              </tbody>
            </table>
          </div>
          ${KhoUI.renderPagerHTML('doc-pager', docPg)}
        </div>
      </div>`;

    KhoUI.bindPager(container, 'doc-pager', function (p) {
      uiState.page = p;
      ctx.rerender();
    });

    container.querySelectorAll('#doc-status-pills [data-st]').forEach(function (btn) {
      btn.onclick = function () {
        uiState.status = btn.getAttribute('data-st');
        uiState.page = 1;
        ctx.rerender();
      };
    });
    const whSel = container.querySelector('#doc-wh-filter');
    if (whSel) {
      whSel.onchange = function () {
        uiState.warehouseId = whSel.value;
        uiState.page = 1;
        ctx.rerender();
      };
    }
    const searchInp = container.querySelector('#doc-search');
    if (searchInp) {
      searchInp.oninput = function () {
        uiState.search = searchInp.value;
        uiState.page = 1;
        ctx.rerenderKeepFocus('doc-search', searchInp.selectionStart);
      };
    }
    container.querySelector('#btn-create-doc').onclick = function () {
      ViewsDocs.openDocumentModal(ctx, mode, null);
    };
    container.querySelectorAll('[data-open-doc]').forEach(function (btn) {
      btn.onclick = function () {
        const doc = state.documents.find(function (d) { return d.id === btn.getAttribute('data-open-doc'); });
        if (doc) ViewsDocs.openDocumentModal(ctx, doc.type, doc);
      };
    });
    container.querySelectorAll('[data-print-doc]').forEach(function (btn) {
      btn.onclick = function () {
        const doc = state.documents.find(function (d) { return d.id === btn.getAttribute('data-print-doc'); });
        if (doc) {
          KhoUI.openPrintModal(doc, state, function (newPaperSize) {
            ctx.mutateState(function (draft) { draft.settings.paperSize = newPaperSize; }, null, true);
          });
        }
      };
    });
    container.querySelectorAll('[data-del-doc]').forEach(function (btn) {
      btn.onclick = async function () {
        const did = btn.getAttribute('data-del-doc');
        const doc = state.documents.find(function (d) { return d.id === did; });
        if (!doc || doc.status !== 'DRAFT') return;
        const ok = await KhoUI.confirmDialog({
          title: 'Xóa phiếu nháp',
          message: `Xóa vĩnh viễn phiếu nháp ${doc.docNo}?`,
          danger: true,
          confirmText: 'Xóa nháp',
        });
        if (!ok) return;
        ctx.mutateState(function (draft) {
          draft.documents = draft.documents.filter(function (d) { return d.id !== did; });
          ctx.pushAudit(draft, 'XÓA NHÁP', doc.type, doc.docNo, `Xóa phiếu nháp ${doc.docNo}`);
        }, `Đã xóa phiếu nháp ${doc.docNo}.`);
      };
    });
    container.querySelectorAll('[data-cancel-doc]').forEach(function (btn) {
      btn.onclick = function () {
        const doc = state.documents.find(function (d) { return d.id === btn.getAttribute('data-cancel-doc'); });
        if (doc) handleCancelApprovedDoc(ctx, doc);
      };
    });
  };

  async function handleCancelApprovedDoc(ctx, doc) {
    const reason = await KhoUI.confirmDialog({
      title: `Hủy chứng từ ${doc.docNo}`,
      message: 'Phiếu đã duyệt đang khóa dữ liệu. Khi bấm Hủy phiếu, hệ thống sẽ kiểm tra tính toàn vẹn và tự động hoàn lại tồn kho tương ứng.',
      inputLabel: 'Lý do hủy phiếu *',
      inputPlaceholder: 'VD: Nhập nhầm đơn giá / Khách trả lại / Lập lại phiếu mới...',
      required: true,
      danger: true,
      confirmText: 'Xác nhận Hủy phiếu',
    });
    if (!reason) return;

    const check = KhoEngine.validateDocumentMutation(ctx.state, doc, 'CANCELLED');
    if (!check.ok) {
      KhoUI.toast(check.error, 'error');
      return;
    }

    KhoUI.closeModal();
    ctx.mutateState(function (draft) {
      draft.documents = draft.documents.map(function (d) {
        if (d.id !== doc.id) return d;
        return Object.assign({}, d, {
          status: 'CANCELLED',
          cancelledAt: new Date().toISOString(),
          cancelledBy: draft.settings.currentOperator,
          cancelReason: reason,
        });
      });
      ctx.pushAudit(draft, 'HỦY PHIẾU', doc.type, doc.docNo, `Hủy phiếu ${doc.docNo} (hoàn tồn kho). Lý do: ${reason}`);
    }, `Đã hủy phiếu ${doc.docNo} và tự động hoàn lại tồn kho.`);
  }

  /**
   * Mở Modal tạo mới / chỉnh sửa / xem chi tiết phiếu (PN, PX, CK, KK)
   */
  ViewsDocs.openDocumentModal = function (ctx, docType, existingDoc, presetLines) {
    const e = KhoUtils.escapeHTML;
    const state = ctx.state;
    const meta = DOC_META[docType] || DOC_META.PN;
    const today = KhoUtils.todayISO();
    const isNew = !existingDoc;
    const productsById = {};
    (state.products || []).forEach(function (p) { productsById[p.id] = p; });
    const warehouses = state.warehouses || [];
    const defaultWhId = (warehouses[0] && warehouses[0].id) || '';
    const secondWhId = (warehouses[1] && warehouses[1].id) || defaultWhId;

    const suppliers = (state.partners || []).filter(function (p) { return p.type === 'SUPPLIER'; });
    const receivers = (state.partners || []).filter(function (p) { return p.type === 'RECEIVER'; });

    let doc;
    let restoredFromTemp = false;
    if (existingDoc) {
      doc = JSON.parse(JSON.stringify(existingDoc));
    } else {
      const sameTypeDocs = (state.documents || []).filter(function (d) { return d.type === docType; });
      const tempDraft = (!presetLines || presetLines.length === 0) ? readTempDraft(docType) : null;
      if (tempDraft && Array.isArray(tempDraft.lines)) {
        doc = tempDraft;
        // Làm sạch các ID đã bị xóa (khi user vừa xóa dữ liệu / xóa kho / xóa hàng)
        const hasWh = function (wid) { return warehouses.some(function (w) { return w.id === wid; }); };
        if (doc.warehouseId && !hasWh(doc.warehouseId)) doc.warehouseId = defaultWhId;
        if (!doc.warehouseId && !doc.warehouseName) doc.warehouseId = defaultWhId;
        if (doc.fromWarehouseId && !hasWh(doc.fromWarehouseId)) doc.fromWarehouseId = defaultWhId;
        if (doc.toWarehouseId && !hasWh(doc.toWarehouseId)) doc.toWarehouseId = secondWhId;
        if (doc.supplierId && !suppliers.some(function (s) { return s.id === doc.supplierId; })) doc.supplierId = '';
        if (doc.receiverId && !receivers.some(function (r) { return r.id === doc.receiverId; })) doc.receiverId = '';
        doc.lines = doc.lines.map(function (ln) {
          const copy = Object.assign({}, ln);
          if (copy.warehouseId && !hasWh(copy.warehouseId)) copy.warehouseId = doc.warehouseId;
          if (copy.productId && !productsById[copy.productId]) copy.productId = '';
          return copy;
        });
        // Đảm bảo số phiếu không trùng phiếu đã lưu
        const taken = sameTypeDocs.some(function (d) { return d.docNo === doc.docNo && d.status !== 'CANCELLED'; });
        if (!doc.docNo || taken) {
          doc.docNo = KhoUtils.generateDocNo(meta.prefix, doc.docDate || today, sameTypeDocs);
        }
        restoredFromTemp = true;
      } else {
        doc = {
          id: KhoUtils.uid('doc'),
          type: docType,
          docNo: KhoUtils.generateDocNo(meta.prefix, today, sameTypeDocs),
          docDate: today,
          status: 'DRAFT',
          warehouseId: defaultWhId,
          fromWarehouseId: defaultWhId,
          toWarehouseId: secondWhId,
          supplierId: (suppliers[0] && suppliers[0].id) || '',
          receiverId: (receivers[0] && receivers[0].id) || '',
          reason: 'Dùng nội bộ',
          auditor: (state.settings && state.settings.currentOperator) || '',
          note: '',
          createdBy: (state.settings && state.settings.currentOperator) || '',
          createdAt: new Date().toISOString(),
          lines: Array.isArray(presetLines) && presetLines.length > 0 ? presetLines : [],
        };
      }
      if (doc.lines.length === 0 && docType !== 'KK') {
        doc.lines.push(createEmptyLine(docType, doc.warehouseId, doc.warehouseName));
      }
    }

    let docNoManuallyEdited = !isNew;
    const isLocked = doc.status !== 'DRAFT';

    function persistTemp() {
      if (isNew && !isLocked) saveTempDraft(docType, doc);
    }

    function createEmptyLine(type, whId, whName) {
      if (type === 'PN') {
        return { id: KhoUtils.uid('ln'), productId: '', sku: '', name: '', altName: '', unit: '', qty: 1, unitPrice: 0, total: 0, note: '', warehouseId: whId || defaultWhId, warehouseName: whName || '', locationText: '' };
      }
      if (type === 'PX') {
        return { id: KhoUtils.uid('ln'), productId: '', qty: 1, unitPrice: 0, manualPrice: false, total: 0, note: '' };
      }
      if (type === 'CK') {
        return { id: KhoUtils.uid('ln'), productId: '', qty: 1, unitPrice: 0, total: 0, toLocationText: '', note: '' };
      }
      return { id: KhoUtils.uid('ln'), productId: '', systemQty: 0, actualQty: 0, diffQty: 0, unitPrice: 0, diffValue: 0, note: '' };
    }

    function getAsOfLedger() {
      return KhoEngine.replayLedger(state, { maxDate: doc.docDate || today });
    }

    function computeModalTotalsHTML() {
      if (docType === 'KK') {
        let plus = 0;
        let minus = 0;
        doc.lines.forEach(function (ln) {
          const d = Number(ln.diffQty) || 0;
          if (d > 0) plus += d;
          if (d < 0) minus += Math.abs(d);
        });
        return `Chênh lệch: <strong style="color:#059669">+${KhoUtils.formatQty(plus)} thừa</strong> · <strong style="color:#dc2626">-${KhoUtils.formatQty(minus)} thiếu</strong>`;
      }
      const sum = doc.lines.reduce(function (s, ln) {
        return s + Math.round((Number(ln.qty) || 0) * (Number(ln.unitPrice) || 0));
      }, 0);
      return `Tổng thành tiền: <strong style="font-size:15px;color:#1e3a5f">${KhoUtils.formatMoney(sum)} đ</strong> <span class="muted">(${e(KhoUtils.numberToVietnameseWords(sum))})</span>`;
    }

    function renderHeaderFormHTML() {
      const whOpts = function (selected) {
        return warehouses.map(function (w) {
          return `<option value="${e(w.id)}" ${selected === w.id ? 'selected' : ''}>${e(w.name)}</option>`;
        }).join('');
      };
      const supOpts = ['<option value="">-- Chọn Nhà cung cấp --</option>'].concat(
        suppliers.map(function (s) { return `<option value="${e(s.id)}" ${doc.supplierId === s.id ? 'selected' : ''}>${e(s.name)}</option>`; })
      ).join('');
      const recOpts = ['<option value="">-- Chọn Bộ phận / Người nhận --</option>'].concat(
        receivers.map(function (r) { return `<option value="${e(r.id)}" ${doc.receiverId === r.id ? 'selected' : ''}>${e(r.name)}</option>`; })
      ).join('');
      const reasons = ['Dùng nội bộ', 'Xuất bán', 'Xuất hủy', 'Xuất bảo hành', 'Khác'];
      const reasonOpts = reasons.map(function (r) {
        return `<option value="${e(r)}" ${doc.reason === r ? 'selected' : ''}>${e(r)}</option>`;
      }).join('');

      let specificFields = '';
      if (docType === 'PN') {
        const curSupObj = suppliers.find(function (s) { return s.id === doc.supplierId; });
        const curSupDisplay = doc.supplierName !== undefined ? doc.supplierName : (curSupObj ? curSupObj.name : '');
        const curWhObj = warehouses.find(function (w) { return w.id === doc.warehouseId; });
        const curWhDisplay = doc.warehouseName !== undefined ? doc.warehouseName : (curWhObj ? curWhObj.name : '');
        specificFields = `
          <div class="field">
            <label class="field-label">Nhà cung cấp</label>
            <input class="input" id="df-supplier-input" value="${e(curSupDisplay)}" placeholder="Chọn hoặc gõ tên NCC mới..." ${isLocked ? 'disabled' : ''} />
          </div>
          <div class="field">
            <label class="field-label">Kho nhập chính *</label>
            <input class="input" id="df-wh-input" value="${e(curWhDisplay)}" placeholder="Chọn kho hoặc gõ tên kho mới..." ${isLocked ? 'disabled' : ''} />
          </div>`;
      } else if (docType === 'PX') {
        const curRecObj = receivers.find(function (r) { return r.id === doc.receiverId; });
        const curRecDisplay = doc.receiverName !== undefined ? doc.receiverName : (curRecObj ? curRecObj.name : '');
        specificFields = `
          <div class="field">
            <label class="field-label">Kho xuất *</label>
            <select class="select" id="df-wh" ${isLocked ? 'disabled' : ''}>${whOpts(doc.warehouseId)}</select>
          </div>
          <div class="field">
            <label class="field-label">Người / Bộ phận nhận</label>
            <input class="input" id="df-receiver-input" value="${e(curRecDisplay)}" placeholder="Chọn hoặc gõ tên người nhận..." ${isLocked ? 'disabled' : ''} />
          </div>
          <div class="field">
            <label class="field-label">Lý do xuất</label>
            <select class="select" id="df-reason" ${isLocked ? 'disabled' : ''}>${reasonOpts}</select>
          </div>`;
      } else if (docType === 'CK') {
        specificFields = `
          <div class="field">
            <label class="field-label">Kho xuất chuyển đi *</label>
            <select class="select" id="df-from-wh" ${isLocked ? 'disabled' : ''}>${whOpts(doc.fromWarehouseId)}</select>
          </div>
          <div class="field">
            <label class="field-label">Kho nhận chuyển đến *</label>
            <select class="select" id="df-to-wh" ${isLocked ? 'disabled' : ''}>${whOpts(doc.toWarehouseId)}</select>
          </div>`;
      } else if (docType === 'KK') {
        specificFields = `
          <div class="field">
            <label class="field-label">Kho kiểm kê *</label>
            <select class="select" id="df-wh" ${isLocked ? 'disabled' : ''}>${whOpts(doc.warehouseId)}</select>
          </div>
          <div class="field">
            <label class="field-label">Người kiểm kê</label>
            <input class="input" id="df-auditor" value="${e(doc.auditor || '')}" ${isLocked ? 'disabled' : ''} />
          </div>
          ${doc.adjustmentDocNo ? `
            <div class="field">
              <label class="field-label">Số phiếu điều chỉnh đã sinh</label>
              <input class="input mono fw-700" value="${e(doc.adjustmentDocNo)}" disabled />
            </div>` : ''}`;
      }

      return `
        ${doc.status === 'APPROVED' ? `
          <div class="alert-banner alert-info">
            ${KhoIcons.svg('lock', 16)}
            <div><strong>Đã duyệt & khóa sửa.</strong> Muốn điều chỉnh, bấm <strong>Hủy phiếu</strong> để hoàn tồn hoặc tạo phiếu mới.</div>
          </div>` : ''}
        ${doc.status === 'CANCELLED' ? `
          <div class="alert-banner alert-danger">
            ${KhoIcons.svg('alert', 16)}
            <div><strong>Phiếu đã hủy:</strong> ${e(doc.cancelReason || '—')} (${KhoUtils.formatDateTimeVN(doc.cancelledAt)})</div>
          </div>` : ''}

        <div class="form-grid-4" style="margin-bottom:12px">
          <div class="field">
            <label class="field-label">Số phiếu *</label>
            <input class="input mono fw-700" id="df-docno" value="${e(doc.docNo)}" ${isLocked ? 'disabled' : ''} />
          </div>
          <div class="field">
            <label class="field-label">Ngày chứng từ *</label>
            <input class="input" type="date" id="df-date" value="${e(doc.docDate)}" ${isLocked ? 'disabled' : ''} />
          </div>
          ${specificFields}
          <div class="field" style="${docType === 'PX' ? 'grid-column: span 3' : 'grid-column: 1 / -1'}">
            <label class="field-label">Ghi chú chung</label>
            <input class="input" id="df-note" value="${e(doc.note || '')}" placeholder="Diễn giải nội dung chứng từ..." ${isLocked ? 'disabled' : ''} />
          </div>
        </div>`;
    }

    function renderLinesTableHTML() {
      const asOfLedger = getAsOfLedger();
      const whOptsForLine = function (selected) {
        return warehouses.map(function (w) {
          return `<option value="${e(w.id)}" ${selected === w.id ? 'selected' : ''}>${e(w.name)}</option>`;
        }).join('');
      };

      // Tổng SL yêu cầu theo mã hàng (dùng cảnh báo PX / CK khi có nhiều dòng cùng mã)
      const requestedMap = {};
      doc.lines.forEach(function (ln) {
        if (ln.productId) requestedMap[ln.productId] = (requestedMap[ln.productId] || 0) + (Number(ln.qty) || 0);
      });

      if (docType === 'PN') {
        // Đúng thứ tự cột: STT | Mã hàng | Tên hàng | ĐVT | SL | Giá nhập (ĐG) | TT (Thành tiền) | Ghi chú | Kho | Vị trí để (Kệ/Hộp)
        return `
          <div class="table-wrap">
            <table class="erp-table">
              <thead>
                <tr>
                  <th class="tc" style="width:36px">STT</th>
                  <th style="min-width:115px">Mã hàng</th>
                  <th style="min-width:140px">Tên kỹ thuật</th>
                  <th style="min-width:130px">Tên truyền thống</th>
                  <th class="tc" style="width:78px">ĐVT</th>
                  <th class="tr" style="width:72px">SL</th>
                  <th class="tr" style="width:104px">Giá nhập (ĐG)</th>
                  <th class="tr" style="width:100px">TT (Thành tiền)</th>
                  <th style="min-width:95px">Ghi chú</th>
                  <th style="min-width:118px">Kho</th>
                  <th style="min-width:90px">Vị trí (Kệ/Hộp)</th>
                  ${!isLocked ? '<th class="tc" style="width:36px"></th>' : ''}
                </tr>
              </thead>
              <tbody>
                ${doc.lines.map(function (ln, idx) {
                  const p = productsById[ln.productId];
                  const tt = Math.round((Number(ln.qty) || 0) * (Number(ln.unitPrice) || 0));
                  const skuVal = p ? p.sku : (ln.sku || '');
                  const nameVal = p ? p.name : (ln.name || '');
                  const altNameVal = p ? (p.altName || '') : (ln.altName || '');
                  const unitVal = p ? p.unit : (ln.unit || '');
                  const locVal = ln.locationText || (p ? KhoUtils.formatLocation(p) : '');
                  return `
                    <tr data-line-idx="${idx}">
                      <td class="tc muted">${idx + 1}</td>
                      <td>
                        <input class="input input-sm mono ln-sku-input" data-idx="${idx}" value="${e(skuVal)}" placeholder="Mã (hoặc bỏ trống)..." ${isLocked ? 'disabled' : ''} />
                      </td>
                      <td>
                        <input class="input input-sm fw-600 ln-name" data-idx="${idx}" value="${e(nameVal)}" placeholder="Tên kỹ thuật..." ${isLocked ? 'disabled' : (p ? 'readonly title="Tên theo danh mục"' : '')} />
                      </td>
                      <td>
                        <input class="input input-sm ln-altname" data-idx="${idx}" value="${e(altNameVal)}" placeholder="Tên gọi khác..." ${isLocked ? 'disabled' : (p ? 'readonly title="Tên truyền thống theo danh mục"' : '')} />
                      </td>
                      <td>
                        <input class="input input-sm tc ln-unit" data-idx="${idx}" value="${e(unitVal)}" placeholder="ĐVT..." autocomplete="off" ${isLocked ? 'disabled' : (p ? 'readonly title="ĐVT theo danh mục"' : '')} />
                      </td>
                      <td>
                        <input class="input input-sm num ln-qty" type="number" min="0" step="any" data-idx="${idx}" value="${ln.qty}" ${isLocked ? 'disabled' : ''} />
                      </td>
                      <td>
                        <input class="input input-sm num ln-price" type="number" min="0" step="any" data-idx="${idx}" value="${ln.unitPrice}" ${isLocked ? 'disabled' : ''} />
                      </td>
                      <td class="tr fw-700 ln-total" data-idx="${idx}">${KhoUtils.formatMoney(tt)}</td>
                      <td>
                        <input class="input input-sm ln-note" data-idx="${idx}" value="${e(ln.note || '')}" placeholder="Ghi chú..." ${isLocked ? 'disabled' : ''} />
                      </td>
                      <td>
                        <input class="input input-sm ln-wh-input" data-idx="${idx}" value="${e(ln.warehouseName !== undefined && ln.warehouseName !== '' ? ln.warehouseName : ((warehouses.find(function (w) { return w.id === (ln.warehouseId || doc.warehouseId); }) || {}).name || doc.warehouseName || ''))}" placeholder="Chọn hoặc gõ kho mới..." ${isLocked ? 'disabled' : ''} />
                      </td>
                      <td>
                        <input class="input input-sm ln-loc" data-idx="${idx}" value="${e(locVal === '—' ? '' : locVal)}" placeholder="Kệ - Hộp" ${isLocked ? 'disabled' : ''} />
                      </td>
                      ${!isLocked ? `<td class="tc"><button class="btn btn-xs btn-outline-danger ln-del" data-idx="${idx}" title="Xóa dòng">${KhoIcons.svg('x', 13)}</button></td>` : ''}
                    </tr>`;
                }).join('')}
              </tbody>
            </table>
          </div>`;
      }

      if (docType === 'PX') {
        // Đúng thứ tự cột: STT | Mã hàng | Tên hàng | ĐVT | SL | Giá xuất (ĐG) | TT (Thành tiền)
        return `
          <div class="table-wrap">
            <table class="erp-table">
              <thead>
                <tr>
                  <th class="tc" style="width:42px">STT</th>
                  <th style="min-width:160px">Mã hàng</th>
                  <th style="min-width:170px">Tên kỹ thuật</th>
                  <th style="min-width:140px">Tên truyền thống</th>
                  <th class="tc" style="width:74px">ĐVT</th>
                  <th class="tr" style="width:115px">SL</th>
                  <th class="tr" style="width:160px">Giá xuất (ĐG)</th>
                  <th class="tr" style="width:130px">TT (Thành tiền)</th>
                  ${!isLocked ? '<th class="tc" style="width:42px"></th>' : ''}
                </tr>
              </thead>
              <tbody>
                ${doc.lines.map(function (ln, idx) {
                  const p = productsById[ln.productId];
                  const stockInfo = p ? KhoEngine.getStockInfo(asOfLedger, doc.warehouseId, p.id) : { qty: 0, avgCost: 0 };
                  const reqTotal = p ? (requestedMap[p.id] || 0) : 0;
                  const overStock = !isLocked && p && reqTotal > stockInfo.qty + 1e-6;
                  const tt = Math.round((Number(ln.qty) || 0) * (Number(ln.unitPrice) || 0));
                  return `
                    <tr data-line-idx="${idx}" class="${overStock ? 'row-danger' : ''}">
                      <td class="tc muted">${idx + 1}</td>
                      <td>
                        <input class="input input-sm mono ln-sku-input" data-idx="${idx}" value="${e(p ? p.sku : '')}" placeholder="Gõ mã/tên..." ${isLocked ? 'disabled' : ''} />
                        ${p ? `<div style="font-size:11px;margin-top:2px;color:${stockInfo.qty <= 0 ? '#dc2626' : '#0369a1'}">Tồn: <strong>${KhoUtils.formatQty(stockInfo.qty)}</strong> · BQGQ: ${KhoUtils.formatMoney(stockInfo.avgCost)}</div>` : ''}
                      </td>
                      <td>
                        <div class="fw-600">${e(p ? p.name : '— Chọn mã hàng —')}</div>
                      </td>
                      <td>
                        <div>${p && p.altName ? e(p.altName) : '<span class="muted">—</span>'}</div>
                      </td>
                      <td class="tc">${e(p ? p.unit : '—')}</td>
                      <td>
                        <input class="input input-sm num ln-qty ${overStock ? 'input-error' : ''}" type="number" min="0" step="any" data-idx="${idx}" value="${ln.qty}" ${isLocked ? 'disabled' : ''} />
                        <div class="ln-stock-err" data-idx="${idx}" style="font-size:11px;color:#dc2626;margin-top:2px;font-weight:600">
                          ${overStock ? `Vượt tồn (${KhoUtils.formatQty(stockInfo.qty)})!` : ''}
                        </div>
                      </td>
                      <td>
                        <input class="input input-sm num ln-price" type="number" min="0" step="any" data-idx="${idx}" value="${ln.unitPrice}" ${isLocked || !ln.manualPrice ? 'disabled' : ''} />
                        ${!isLocked ? `
                          <label style="display:flex;align-items:center;gap:4px;font-size:11px;color:#64748b;margin-top:2px;cursor:pointer">
                            <input type="checkbox" class="ln-manual-price" data-idx="${idx}" ${ln.manualPrice ? 'checked' : ''} />
                            <span>${ln.manualPrice ? 'Đang sửa tay' : 'Sửa giá tay'}</span>
                          </label>` : ''}
                      </td>
                      <td class="tr fw-700 ln-total" data-idx="${idx}">${KhoUtils.formatMoney(tt)}</td>
                      ${!isLocked ? `<td class="tc"><button class="btn btn-xs btn-outline-danger ln-del" data-idx="${idx}" title="Xóa dòng">${KhoIcons.svg('x', 13)}</button></td>` : ''}
                    </tr>`;
                }).join('')}
              </tbody>
            </table>
          </div>`;
      }

      if (docType === 'CK') {
        return `
          <div class="table-wrap">
            <table class="erp-table">
              <thead>
                <tr>
                  <th class="tc" style="width:42px">STT</th>
                  <th style="min-width:170px">Mã hàng</th>
                  <th>Tên hàng</th>
                  <th class="tc" style="width:70px">ĐVT</th>
                  <th class="tr" style="width:120px">SL chuyển</th>
                  <th class="tr" style="width:120px">Đơn giá BQGQ</th>
                  <th class="tr" style="width:125px">Thành tiền</th>
                  <th>Ghi chú / Vị trí mới</th>
                  ${!isLocked ? '<th class="tc" style="width:42px"></th>' : ''}
                </tr>
              </thead>
              <tbody>
                ${doc.lines.map(function (ln, idx) {
                  const p = productsById[ln.productId];
                  const stockInfo = p ? KhoEngine.getStockInfo(asOfLedger, doc.fromWarehouseId, p.id) : { qty: 0, avgCost: 0 };
                  const reqTotal = p ? (requestedMap[p.id] || 0) : 0;
                  const overStock = !isLocked && p && reqTotal > stockInfo.qty + 1e-6;
                  const tt = Math.round((Number(ln.qty) || 0) * (Number(ln.unitPrice) || 0));
                  return `
                    <tr data-line-idx="${idx}" class="${overStock ? 'row-danger' : ''}">
                      <td class="tc muted">${idx + 1}</td>
                      <td>
                        <input class="input input-sm mono ln-sku-input" data-idx="${idx}" value="${e(p ? p.sku : '')}" placeholder="Gõ mã/tên hàng..." ${isLocked ? 'disabled' : ''} />
                        ${p ? `<div style="font-size:11px;margin-top:2px;color:#0369a1">Tồn kho xuất: <strong>${KhoUtils.formatQty(stockInfo.qty)}</strong></div>` : ''}
                      </td>
                      <td>
                        <div class="fw-600">${e(p ? p.name : '— Chọn mã hàng —')}</div>
                        ${p && p.altName ? `<div class="muted" style="font-size:11.5px">${e(p.altName)}</div>` : ''}
                      </td>
                      <td class="tc">${e(p ? p.unit : '—')}</td>
                      <td>
                        <input class="input input-sm num ln-qty ${overStock ? 'input-error' : ''}" type="number" min="0" step="any" data-idx="${idx}" value="${ln.qty}" ${isLocked ? 'disabled' : ''} />
                        <div class="ln-stock-err" data-idx="${idx}" style="font-size:11px;color:#dc2626;font-weight:600">
                          ${overStock ? `Vượt tồn (${KhoUtils.formatQty(stockInfo.qty)})!` : ''}
                        </div>
                      </td>
                      <td class="tr">${KhoUtils.formatMoney(ln.unitPrice)}</td>
                      <td class="tr fw-700 ln-total" data-idx="${idx}">${KhoUtils.formatMoney(tt)}</td>
                      <td><input class="input input-sm ln-note" data-idx="${idx}" value="${e(ln.note || '')}" placeholder="Ghi chú..." ${isLocked ? 'disabled' : ''} /></td>
                      ${!isLocked ? `<td class="tc"><button class="btn btn-xs btn-outline-danger ln-del" data-idx="${idx}">${KhoIcons.svg('x', 13)}</button></td>` : ''}
                    </tr>`;
                }).join('')}
              </tbody>
            </table>
          </div>`;
      }

      // KK: Kiểm kê & điều chỉnh kho
      return `
        <div class="table-wrap">
          <table class="erp-table">
            <thead>
              <tr>
                <th class="tc" style="width:42px">STT</th>
                <th style="min-width:160px">Mã hàng</th>
                <th>Tên hàng</th>
                <th class="tc" style="width:70px">ĐVT</th>
                <th class="tr" style="width:105px">Tồn phần mềm</th>
                <th class="tr" style="width:115px">SL thực đếm</th>
                <th class="tr" style="width:100px">Chênh lệch</th>
                <th class="tr" style="width:115px">Đơn giá</th>
                <th>Ghi chú kiểm kê</th>
                ${!isLocked ? '<th class="tc" style="width:42px"></th>' : ''}
              </tr>
            </thead>
            <tbody>
              ${doc.lines.length === 0 ? `
                <tr><td colspan="10" class="tc muted" style="padding:20px">Bấm <strong>"Nạp danh sách hàng hóa tại kho"</strong> hoặc <strong>"+ Thêm dòng"</strong> để bắt đầu kiểm kê.</td></tr>
              ` : doc.lines.map(function (ln, idx) {
                const p = productsById[ln.productId];
                const diff = Number(ln.diffQty) || 0;
                const diffColor = diff > 0 ? '#059669' : diff < 0 ? '#dc2626' : '#64748b';
                return `
                  <tr data-line-idx="${idx}">
                    <td class="tc muted">${idx + 1}</td>
                    <td>
                      <input class="input input-sm mono ln-sku-input" data-idx="${idx}" value="${e(p ? p.sku : '')}" placeholder="Gõ mã/tên hàng..." ${isLocked ? 'disabled' : ''} />
                    </td>
                    <td>
                      <div class="fw-600">${e(p ? p.name : '— Chọn mã hàng —')}</div>
                      ${p && p.altName ? `<div class="muted" style="font-size:11.5px">${e(p.altName)}</div>` : ''}
                    </td>
                    <td class="tc">${e(p ? p.unit : '—')}</td>
                    <td class="tr fw-600">${KhoUtils.formatQty(ln.systemQty)}</td>
                    <td>
                      <input class="input input-sm num ln-actual" type="number" min="0" step="any" data-idx="${idx}" value="${ln.actualQty}" ${isLocked ? 'disabled' : ''} />
                    </td>
                    <td class="tr fw-700 ln-diff" data-idx="${idx}" style="color:${diffColor}">
                      ${diff > 0 ? '+' : ''}${KhoUtils.formatQty(diff)}
                    </td>
                    <td>
                      <input class="input input-sm num ln-price" type="number" min="0" step="any" data-idx="${idx}" value="${ln.unitPrice}" ${isLocked ? 'disabled' : ''} />
                    </td>
                    <td><input class="input input-sm ln-note" data-idx="${idx}" value="${e(ln.note || '')}" placeholder="Nguyên nhân lệch..." ${isLocked ? 'disabled' : ''} /></td>
                    ${!isLocked ? `<td class="tc"><button class="btn btn-xs btn-outline-danger ln-del" data-idx="${idx}">${KhoIcons.svg('x', 13)}</button></td>` : ''}
                  </tr>`;
              }).join('')}
            </tbody>
          </table>
        </div>`;
    }

    function refreshFooterSummary(body) {
      const box = body.querySelector('#doc-totals-bar');
      if (box) box.innerHTML = computeModalTotalsHTML();
    }

    function bindModalBody(body, footer) {
      const dfDocNo = body.querySelector('#df-docno');
      const dfDate = body.querySelector('#df-date');
      const dfNote = body.querySelector('#df-note');
      const dfWh = body.querySelector('#df-wh');
      const dfWhInput = body.querySelector('#df-wh-input');
      const dfSup = body.querySelector('#df-supplier');
      const dfSupInput = body.querySelector('#df-supplier-input');
      const dfRec = body.querySelector('#df-receiver');
      const dfRecInput = body.querySelector('#df-receiver-input');
      const dfReason = body.querySelector('#df-reason');
      const dfFromWh = body.querySelector('#df-from-wh');
      const dfToWh = body.querySelector('#df-to-wh');
      const dfAuditor = body.querySelector('#df-auditor');

      if (dfDocNo) dfDocNo.oninput = function () { doc.docNo = dfDocNo.value.trim(); docNoManuallyEdited = true; persistTemp(); };
      if (dfNote) dfNote.oninput = function () { doc.note = dfNote.value; persistTemp(); };
      if (dfSup) dfSup.onchange = function () { doc.supplierId = dfSup.value; persistTemp(); };
      if (dfRec) dfRec.onchange = function () { doc.receiverId = dfRec.value; persistTemp(); };
      if (dfReason) dfReason.onchange = function () { doc.reason = dfReason.value; persistTemp(); };
      if (dfAuditor) dfAuditor.oninput = function () { doc.auditor = dfAuditor.value; persistTemp(); };

      if (dfDate) {
        dfDate.onchange = function () {
          doc.docDate = dfDate.value;
          if (!docNoManuallyEdited) {
            const sameType = (state.documents || []).filter(function (d) { return d.type === docType; });
            doc.docNo = KhoUtils.generateDocNo(meta.prefix, doc.docDate, sameType);
            if (dfDocNo) dfDocNo.value = doc.docNo;
          }
          recalcDraftLineCostsAndRender();
          persistTemp();
        };
      }

      function getWhComboItems() {
        const items = warehouses.map(function (w) {
          return { id: w.id, label: w.name, sub: w.code };
        });
        const extraNames = {};
        if (doc.warehouseName && !doc.warehouseId) extraNames[doc.warehouseName.trim()] = true;
        doc.lines.forEach(function (ln) {
          if (ln.warehouseName && !ln.warehouseId) extraNames[ln.warehouseName.trim()] = true;
        });
        Object.keys(extraNames).forEach(function (nm) {
          if (!nm) return;
          const exists = items.some(function (it) { return KhoUtils.normalizeText(it.label) === KhoUtils.normalizeText(nm); });
          if (!exists) items.push({ id: '', label: nm, sub: 'Kho mới' });
        });
        return items;
      }

      function applyHeaderWhText(rawText) {
        const prevWhId = doc.warehouseId;
        const prevWhName = doc.warehouseName || ((warehouses.find(function (w) { return w.id === prevWhId; }) || {}).name || '');
        const clean = String(rawText || '').trim();
        const norm = KhoUtils.normalizeText(clean);
        const match = clean ? warehouses.find(function (w) {
          return KhoUtils.normalizeText(w.name) === norm || KhoUtils.normalizeText(w.code) === norm;
        }) : null;
        if (match) {
          doc.warehouseId = match.id;
          doc.warehouseName = match.name;
        } else {
          doc.warehouseId = '';
          doc.warehouseName = clean;
        }
        if (docType === 'PN') {
          doc.lines.forEach(function (ln, idx) {
            const lnCurName = ln.warehouseName || ((warehouses.find(function (w) { return w.id === ln.warehouseId; }) || {}).name || '');
            const followedHeader = (!ln.warehouseId && !ln.warehouseName) ||
              (prevWhId && ln.warehouseId === prevWhId) ||
              (prevWhName && KhoUtils.normalizeText(lnCurName) === KhoUtils.normalizeText(prevWhName));
            if (followedHeader) {
              ln.warehouseId = doc.warehouseId;
              ln.warehouseName = doc.warehouseName;
              const lnInp = body.querySelector(`.ln-wh-input[data-idx="${idx}"]`);
              if (lnInp) lnInp.value = doc.warehouseName || '';
            }
          });
        }
        persistTemp();
      }

      if (dfWhInput && !isLocked) {
        dfWhInput.oninput = function () {
          applyHeaderWhText(dfWhInput.value);
        };
        KhoUI.attachQuickCombobox(dfWhInput, getWhComboItems, function (chosen) {
          dfWhInput.value = chosen.label;
          applyHeaderWhText(chosen.label);
        }, { newHintPrefix: 'Tự lưu kho mới' });
      }

      if (dfSupInput && !isLocked) {
        const getSupItems = function () {
          return suppliers.map(function (s) { return { id: s.id, label: s.name, sub: s.code }; });
        };
        const applySupText = function (rawText) {
          const clean = String(rawText || '').trim();
          const norm = KhoUtils.normalizeText(clean);
          const match = clean ? suppliers.find(function (s) {
            return KhoUtils.normalizeText(s.name) === norm || KhoUtils.normalizeText(s.code) === norm;
          }) : null;
          if (match) {
            doc.supplierId = match.id;
            doc.supplierName = match.name;
          } else {
            doc.supplierId = '';
            doc.supplierName = clean;
          }
          persistTemp();
        };
        dfSupInput.oninput = function () { applySupText(dfSupInput.value); };
        KhoUI.attachQuickCombobox(dfSupInput, getSupItems, function (chosen) {
          dfSupInput.value = chosen.label;
          applySupText(chosen.label);
        }, { newHintPrefix: 'Tự lưu NCC mới' });
      }

      if (dfRecInput && !isLocked) {
        const getRecItems = function () {
          return receivers.map(function (r) { return { id: r.id, label: r.name, sub: r.code }; });
        };
        const applyRecText = function (rawText) {
          const clean = String(rawText || '').trim();
          const norm = KhoUtils.normalizeText(clean);
          const match = clean ? receivers.find(function (r) {
            return KhoUtils.normalizeText(r.name) === norm || KhoUtils.normalizeText(r.code) === norm;
          }) : null;
          if (match) {
            doc.receiverId = match.id;
            doc.receiverName = match.name;
          } else {
            doc.receiverId = '';
            doc.receiverName = clean;
          }
          persistTemp();
        };
        dfRecInput.oninput = function () { applyRecText(dfRecInput.value); };
        KhoUI.attachQuickCombobox(dfRecInput, getRecItems, function (chosen) {
          dfRecInput.value = chosen.label;
          applyRecText(chosen.label);
        }, { newHintPrefix: 'Tự lưu người nhận mới' });
      }

      if (dfWh) {
        dfWh.onchange = function () {
          const oldWh = doc.warehouseId;
          doc.warehouseId = dfWh.value;
          if (docType === 'PN') {
            doc.lines.forEach(function (ln) {
              if (!ln.warehouseId || ln.warehouseId === oldWh) ln.warehouseId = doc.warehouseId;
            });
          }
          recalcDraftLineCostsAndRender();
          persistTemp();
        };
      }

      if (dfFromWh) {
        dfFromWh.onchange = function () {
          doc.fromWarehouseId = dfFromWh.value;
          recalcDraftLineCostsAndRender();
          persistTemp();
        };
      }
      if (dfToWh) {
        dfToWh.onchange = function () { doc.toWarehouseId = dfToWh.value; persistTemp(); };
      }

      function recalcDraftLineCostsAndRender() {
        const asOf = getAsOfLedger();
        doc.lines.forEach(function (ln) {
          if (!ln.productId) return;
          if (docType === 'PX' && !ln.manualPrice) {
            const info = KhoEngine.getStockInfo(asOf, doc.warehouseId, ln.productId);
            ln.unitPrice = info.avgCost;
            ln.total = Math.round((Number(ln.qty) || 0) * ln.unitPrice);
          } else if (docType === 'CK') {
            const info = KhoEngine.getStockInfo(asOf, doc.fromWarehouseId, ln.productId);
            ln.unitPrice = info.avgCost;
            ln.total = Math.round((Number(ln.qty) || 0) * ln.unitPrice);
          } else if (docType === 'KK') {
            const info = KhoEngine.getStockInfo(asOf, doc.warehouseId, ln.productId);
            const p = productsById[ln.productId];
            ln.systemQty = info.qty;
            ln.diffQty = Math.round(((Number(ln.actualQty) || 0) - ln.systemQty) * 1000) / 1000;
            ln.unitPrice = info.avgCost > 0 ? info.avgCost : ((p && p.refImportPrice) || 0);
            ln.diffValue = Math.round(ln.diffQty * ln.unitPrice);
          }
        });
        redrawLinesOnly();
      }

      function redrawLinesOnly(focusLineIdx, focusSelector) {
        const holder = body.querySelector('#doc-lines-holder');
        if (!holder) return;
        holder.innerHTML = renderLinesTableHTML();
        bindLineEvents(holder);
        refreshFooterSummary(body);
        persistTemp();
        if (focusLineIdx !== undefined && focusSelector) {
          const target = holder.querySelector(`tr[data-line-idx="${focusLineIdx}"] ${focusSelector}`);
          if (target) {
            target.focus();
            if (typeof target.select === 'function') target.select();
          }
        }
      }

      function applyProductToLine(idx, chosen) {
        const ln = doc.lines[idx];
        ln.productId = chosen.id;
        ln.sku = chosen.sku;
        ln.name = chosen.name;
        ln.altName = chosen.altName || '';
        ln.unit = chosen.unit;
        if (docType === 'PN') {
          if (doc.warehouseName && !doc.warehouseId) {
            ln.warehouseId = '';
            ln.warehouseName = doc.warehouseName;
          } else if (!ln.warehouseName || ln.warehouseId) {
            ln.warehouseId = doc.warehouseId || chosen.defaultWarehouseId || defaultWhId;
            ln.warehouseName = '';
          }
          ln.locationText = KhoUtils.formatLocation(chosen);
          ln.unitPrice = Number(chosen.refImportPrice) || 0;
          ln.total = Math.round((Number(ln.qty) || 0) * ln.unitPrice);
        } else if (docType === 'PX') {
          const st = KhoEngine.getStockInfo(getAsOfLedger(), doc.warehouseId, chosen.id);
          if (!ln.manualPrice) ln.unitPrice = st.avgCost;
          ln.total = Math.round((Number(ln.qty) || 0) * (Number(ln.unitPrice) || 0));
        } else if (docType === 'CK') {
          const st = KhoEngine.getStockInfo(getAsOfLedger(), doc.fromWarehouseId, chosen.id);
          ln.unitPrice = st.avgCost;
          ln.total = Math.round((Number(ln.qty) || 0) * ln.unitPrice);
        } else if (docType === 'KK') {
          const st = KhoEngine.getStockInfo(getAsOfLedger(), doc.warehouseId, chosen.id);
          ln.systemQty = st.qty;
          ln.actualQty = st.qty;
          ln.diffQty = 0;
          ln.unitPrice = st.avgCost > 0 ? st.avgCost : (Number(chosen.refImportPrice) || 0);
          ln.diffValue = 0;
        }
      }

      function bindLineEvents(holder) {
        const asOf = getAsOfLedger();

        // Searchable SKU Combobox cho từng dòng (trên PN cho phép gõ mã mới tự lưu; trên PX/CK ưu tiên hiện hàng còn tồn trước)
        const skuSortFn = (docType === 'PX' || docType === 'CK')
          ? function (a, b) {
              const checkWh = docType === 'PX' ? doc.warehouseId : doc.fromWarehouseId;
              const qa = KhoEngine.getStockInfo(asOf, checkWh, a.id).qty;
              const qb = KhoEngine.getStockInfo(asOf, checkWh, b.id).qty;
              if ((qb > 0) !== (qa > 0)) return qb > 0 ? 1 : -1;
              return qb - qa;
            }
          : null;

        holder.querySelectorAll('.ln-sku-input').forEach(function (inp) {
          const idx = parseInt(inp.getAttribute('data-idx'), 10);
          KhoUI.attachSkuCombobox(
            inp,
            state.products || [],
            function (prod) {
              if (docType === 'PX' || docType === 'KK') {
                const st = KhoEngine.getStockInfo(asOf, doc.warehouseId, prod.id);
                return `Tồn: ${KhoUtils.formatQty(st.qty)} ${prod.unit} | BQGQ: ${KhoUtils.formatMoney(st.avgCost)}đ`;
              }
              if (docType === 'CK') {
                const st = KhoEngine.getStockInfo(asOf, doc.fromWarehouseId, prod.id);
                return `Tồn kho xuất: ${KhoUtils.formatQty(st.qty)} ${prod.unit}`;
              }
              return `Giá TK: ${KhoUtils.formatMoney(prod.refImportPrice || 0)}đ`;
            },
            function (chosen) {
              applyProductToLine(idx, chosen);
              redrawLinesOnly(idx, docType === 'KK' ? '.ln-actual' : '.ln-qty');
            },
            {
              allowCustom: docType === 'PN',
              sortFn: skuSortFn,
              onCustomEnter: function () {
                const nameInp = holder.querySelector(`tr[data-line-idx="${idx}"] .ln-name`);
                if (nameInp) nameInp.focus();
              },
            }
          );

          if (docType === 'PN') {
            inp.addEventListener('input', function () {
              const ln = doc.lines[idx];
              const val = inp.value.trim();
              const matched = val
                ? (state.products || []).find(function (p) { return String(p.sku || '').trim().toUpperCase() === val.toUpperCase(); })
                : null;
              if (matched && ln.productId !== matched.id) {
                applyProductToLine(idx, matched);
                const row = holder.querySelector(`tr[data-line-idx="${idx}"]`);
                if (row) {
                  const nameEl = row.querySelector('.ln-name');
                  const altEl = row.querySelector('.ln-altname');
                  const unitEl = row.querySelector('.ln-unit');
                  const priceEl = row.querySelector('.ln-price');
                  const locEl = row.querySelector('.ln-loc');
                  if (nameEl) { nameEl.value = matched.name; nameEl.readOnly = true; }
                  if (altEl) { altEl.value = matched.altName || ''; altEl.readOnly = true; }
                  if (unitEl) { unitEl.value = matched.unit; unitEl.readOnly = true; }
                  if (priceEl) priceEl.value = ln.unitPrice;
                  if (locEl && !locEl.value) locEl.value = ln.locationText === '—' ? '' : ln.locationText;
                  const ttCell = holder.querySelector(`.ln-total[data-idx="${idx}"]`);
                  if (ttCell) ttCell.textContent = KhoUtils.formatMoney(ln.total);
                }
                refreshFooterSummary(body);
              } else if (!matched) {
                if (ln.productId) {
                  ln.productId = '';
                  const row = holder.querySelector(`tr[data-line-idx="${idx}"]`);
                  if (row) {
                    const nameEl = row.querySelector('.ln-name');
                    const altEl = row.querySelector('.ln-altname');
                    const unitEl = row.querySelector('.ln-unit');
                    if (nameEl) { nameEl.readOnly = false; nameEl.value = ''; ln.name = ''; }
                    if (altEl) { altEl.readOnly = false; altEl.value = ''; ln.altName = ''; }
                    if (unitEl) { unitEl.readOnly = false; unitEl.value = ''; ln.unit = ''; }
                  }
                }
                ln.sku = inp.value;
              }
              persistTemp();
            });
          } else {
            // PX / CK / KK: nếu gõ khớp chính xác mã, tên kỹ thuật hoặc tên truyền thống thì tự chọn
            inp.addEventListener('input', function () {
              const ln = doc.lines[idx];
              const val = inp.value.trim();
              const norm = KhoUtils.normalizeText(val);
              const matched = val
                ? (state.products || []).find(function (p) {
                    return String(p.sku || '').trim().toUpperCase() === val.toUpperCase() ||
                      KhoUtils.normalizeText(p.name) === norm ||
                      (p.altName && KhoUtils.normalizeText(p.altName) === norm);
                  })
                : null;
              if (matched && ln.productId !== matched.id) {
                applyProductToLine(idx, matched);
                redrawLinesOnly(idx, docType === 'KK' ? '.ln-actual' : '.ln-qty');
              } else if (!matched && ln.productId) {
                ln.productId = '';
                persistTemp();
              }
            });
          }
        });

        holder.querySelectorAll('.ln-name').forEach(function (inp) {
          const idx = parseInt(inp.getAttribute('data-idx'), 10);
          inp.oninput = function () {
            doc.lines[idx].name = inp.value;
            persistTemp();
          };
        });

        holder.querySelectorAll('.ln-altname').forEach(function (inp) {
          const idx = parseInt(inp.getAttribute('data-idx'), 10);
          inp.oninput = function () {
            doc.lines[idx].altName = inp.value;
            persistTemp();
          };
        });

        function getUnitComboItems() {
          const lineUnits = doc.lines.map(function (l) { return l.unit; });
          return KhoUtils.getUnitSuggestions(state, lineUnits).map(function (u) {
            return { id: u, label: u, sub: '' };
          });
        }

        holder.querySelectorAll('.ln-unit').forEach(function (inp) {
          const idx = parseInt(inp.getAttribute('data-idx'), 10);
          inp.oninput = function () {
            doc.lines[idx].unit = inp.value;
            persistTemp();
          };
          if (!isLocked) {
            KhoUI.attachQuickCombobox(inp, getUnitComboItems, function (chosen) {
              inp.value = chosen.label;
              doc.lines[idx].unit = chosen.label;
              persistTemp();
            }, {
              newHintPrefix: 'Dùng ĐVT mới',
              selectOnFocus: true,
              hideWhenEmpty: true,
              minWidth: 160,
              onEnter: function () {
                const qtyInp = holder.querySelector(`tr[data-line-idx="${idx}"] .ln-qty`);
                if (qtyInp) { qtyInp.focus(); qtyInp.select(); }
              },
            });
          }
        });

        // Cập nhật SL tức thời (không mất focus)
        holder.querySelectorAll('.ln-qty').forEach(function (inp) {
          const idx = parseInt(inp.getAttribute('data-idx'), 10);
          inp.onfocus = function () { if (typeof inp.select === 'function') inp.select(); };
          inp.oninput = function () {
            const ln = doc.lines[idx];
            ln.qty = Math.max(0, Number(inp.value) || 0);
            ln.total = Math.round(ln.qty * (Number(ln.unitPrice) || 0));
            const ttCell = holder.querySelector(`.ln-total[data-idx="${idx}"]`);
            if (ttCell) ttCell.textContent = KhoUtils.formatMoney(ln.total);

            if ((docType === 'PX' || docType === 'CK') && ln.productId) {
              const checkWh = docType === 'PX' ? doc.warehouseId : doc.fromWarehouseId;
              const st = KhoEngine.getStockInfo(asOf, checkWh, ln.productId);
              const totalReq = doc.lines
                .filter(function (x) { return x.productId === ln.productId; })
                .reduce(function (s, x) { return s + (Number(x.qty) || 0); }, 0);
              const over = totalReq > st.qty + 1e-6;
              doc.lines.forEach(function (otherLn, oIdx) {
                if (otherLn.productId !== ln.productId) return;
                const oInp = holder.querySelector(`.ln-qty[data-idx="${oIdx}"]`);
                if (oInp) oInp.classList.toggle('input-error', over);
                const rowEl = holder.querySelector(`tr[data-line-idx="${oIdx}"]`);
                if (rowEl) rowEl.classList.toggle('row-danger', over);
                const errEl = holder.querySelector(`.ln-stock-err[data-idx="${oIdx}"]`);
                if (errEl) errEl.textContent = over ? `Vượt tồn (${KhoUtils.formatQty(st.qty)})!` : '';
              });
            }
            refreshFooterSummary(body);
            persistTemp();
          };
          inp.onkeydown = function (ev) {
            if (ev.key !== 'Enter') return;
            ev.preventDefault();
            const priceInp = holder.querySelector(`tr[data-line-idx="${idx}"] .ln-price:not(:disabled)`);
            if (priceInp) {
              priceInp.focus();
              priceInp.select();
            } else if (idx === doc.lines.length - 1) {
              doc.lines.push(createEmptyLine(docType, doc.warehouseId, doc.warehouseName));
              redrawLinesOnly(doc.lines.length - 1, '.ln-sku-input');
            } else {
              const nextSku = holder.querySelector(`tr[data-line-idx="${idx + 1}"] .ln-sku-input`);
              if (nextSku) nextSku.focus();
            }
          };
        });

        holder.querySelectorAll('.ln-price').forEach(function (inp) {
          const idx = parseInt(inp.getAttribute('data-idx'), 10);
          inp.onfocus = function () { if (typeof inp.select === 'function') inp.select(); };
          inp.oninput = function () {
            const ln = doc.lines[idx];
            ln.unitPrice = Math.max(0, Math.round(Number(inp.value) || 0));
            if (docType === 'KK') {
              ln.diffValue = Math.round((Number(ln.diffQty) || 0) * ln.unitPrice);
            } else {
              ln.total = Math.round((Number(ln.qty) || 0) * ln.unitPrice);
              const ttCell = holder.querySelector(`.ln-total[data-idx="${idx}"]`);
              if (ttCell) ttCell.textContent = KhoUtils.formatMoney(ln.total);
            }
            refreshFooterSummary(body);
            persistTemp();
          };
          inp.onkeydown = function (ev) {
            if (ev.key !== 'Enter') return;
            ev.preventDefault();
            if (idx === doc.lines.length - 1) {
              doc.lines.push(createEmptyLine(docType, doc.warehouseId, doc.warehouseName));
              redrawLinesOnly(doc.lines.length - 1, '.ln-sku-input');
            } else {
              const nextSku = holder.querySelector(`tr[data-line-idx="${idx + 1}"] .ln-sku-input`);
              if (nextSku) nextSku.focus();
            }
          };
        });

        holder.querySelectorAll('.ln-manual-price').forEach(function (cb) {
          const idx = parseInt(cb.getAttribute('data-idx'), 10);
          cb.onchange = function () {
            const ln = doc.lines[idx];
            ln.manualPrice = cb.checked;
            if (!ln.manualPrice && ln.productId) {
              const st = KhoEngine.getStockInfo(asOf, doc.warehouseId, ln.productId);
              ln.unitPrice = st.avgCost;
              ln.total = Math.round((Number(ln.qty) || 0) * ln.unitPrice);
            }
            redrawLinesOnly(idx, '.ln-price');
          };
        });

        holder.querySelectorAll('.ln-actual').forEach(function (inp) {
          const idx = parseInt(inp.getAttribute('data-idx'), 10);
          inp.oninput = function () {
            const ln = doc.lines[idx];
            ln.actualQty = Math.max(0, Number(inp.value) || 0);
            ln.diffQty = Math.round((ln.actualQty - (Number(ln.systemQty) || 0)) * 1000) / 1000;
            ln.diffValue = Math.round(ln.diffQty * (Number(ln.unitPrice) || 0));
            const diffEl = holder.querySelector(`.ln-diff[data-idx="${idx}"]`);
            if (diffEl) {
              diffEl.textContent = (ln.diffQty > 0 ? '+' : '') + KhoUtils.formatQty(ln.diffQty);
              diffEl.style.color = ln.diffQty > 0 ? '#059669' : ln.diffQty < 0 ? '#dc2626' : '#64748b';
            }
            refreshFooterSummary(body);
            persistTemp();
          };
        });

        holder.querySelectorAll('.ln-note').forEach(function (inp) {
          const idx = parseInt(inp.getAttribute('data-idx'), 10);
          inp.oninput = function () { doc.lines[idx].note = inp.value; persistTemp(); };
        });

        holder.querySelectorAll('.ln-wh-input').forEach(function (inp) {
          const idx = parseInt(inp.getAttribute('data-idx'), 10);
          const applyLineWh = function (rawText) {
            const clean = String(rawText || '').trim();
            const norm = KhoUtils.normalizeText(clean);
            const match = clean ? warehouses.find(function (w) {
              return KhoUtils.normalizeText(w.name) === norm || KhoUtils.normalizeText(w.code) === norm;
            }) : null;
            if (match) {
              doc.lines[idx].warehouseId = match.id;
              doc.lines[idx].warehouseName = match.name;
            } else {
              doc.lines[idx].warehouseId = '';
              doc.lines[idx].warehouseName = clean;
            }
            persistTemp();
          };
          inp.oninput = function () { applyLineWh(inp.value); };
          if (!isLocked) {
            KhoUI.attachQuickCombobox(inp, getWhComboItems, function (chosen) {
              inp.value = chosen.label;
              applyLineWh(chosen.label);
            }, { newHintPrefix: 'Tự lưu kho mới' });
          }
        });

        holder.querySelectorAll('.ln-loc').forEach(function (inp) {
          const idx = parseInt(inp.getAttribute('data-idx'), 10);
          inp.oninput = function () { doc.lines[idx].locationText = inp.value; persistTemp(); };
        });

        holder.querySelectorAll('.ln-del').forEach(function (btn) {
          const idx = parseInt(btn.getAttribute('data-idx'), 10);
          btn.onclick = function () {
            doc.lines.splice(idx, 1);
            redrawLinesOnly();
          };
        });
      }

      const initialHolder = body.querySelector('#doc-lines-holder');
      if (initialHolder) bindLineEvents(initialHolder);

      const addLineBtn = body.querySelector('#btn-add-line');
      if (addLineBtn) {
        addLineBtn.onclick = function () {
          doc.lines.push(createEmptyLine(docType, doc.warehouseId, doc.warehouseName));
          redrawLinesOnly(doc.lines.length - 1, '.ln-sku-input');
        };
      }

      const loadStockBtn = body.querySelector('#btn-kk-load-wh');
      if (loadStockBtn) {
        loadStockBtn.onclick = function () {
          const asOf = getAsOfLedger();
          const existingPids = {};
          doc.lines.forEach(function (l) { if (l.productId) existingPids[l.productId] = true; });
          let addedCount = 0;
          (state.products || []).forEach(function (p) {
            if (existingPids[p.id]) return;
            const st = KhoEngine.getStockInfo(asOf, doc.warehouseId, p.id);
            if (st.qty > 0 || p.defaultWarehouseId === doc.warehouseId) {
              doc.lines.push({
                id: KhoUtils.uid('ln'),
                productId: p.id,
                systemQty: st.qty,
                actualQty: st.qty,
                diffQty: 0,
                unitPrice: st.avgCost > 0 ? st.avgCost : (Number(p.refImportPrice) || 0),
                diffValue: 0,
                note: '',
              });
              addedCount++;
            }
          });
          if (addedCount === 0) {
            KhoUI.toast('Đã nạp đầy đủ các mặt hàng thuộc kho này.', 'info');
          } else {
            redrawLinesOnly();
          }
        };
      }

      // Footer actions
      const closeBtn = footer.querySelector('#dm-close');
      if (closeBtn) closeBtn.onclick = KhoUI.closeModal;

      const printBtn = footer.querySelector('#dm-print');
      if (printBtn) {
        printBtn.onclick = function () {
          KhoUI.openPrintModal(doc, state, function (newSize) {
            ctx.mutateState(function (draft) { draft.settings.paperSize = newSize; }, null, true);
          });
        };
      }

      const cancelApprovedBtn = footer.querySelector('#dm-cancel-approved');
      if (cancelApprovedBtn) {
        cancelApprovedBtn.onclick = function () {
          handleCancelApprovedDoc(ctx, existingDoc || doc);
        };
      }

      const cloneBtn = footer.querySelector('#dm-clone-draft');
      if (cloneBtn) {
        cloneBtn.onclick = function () {
          const clonedLines = (doc.lines || []).map(function (ln) {
            return Object.assign({}, ln, { id: KhoUtils.uid('ln') });
          });
          const cloneDoc = Object.assign({}, doc, {
            id: KhoUtils.uid('doc'),
            docNo: KhoUtils.generateDocNo(meta.prefix, today, state.documents.filter(function (d) { return d.type === docType; })),
            docDate: today,
            status: 'DRAFT',
            adjustmentDocNo: undefined,
            approvedAt: undefined,
            cancelledAt: undefined,
            cancelReason: undefined,
            lines: clonedLines,
          });
          KhoUI.closeModal();
          ViewsDocs.openDocumentModal(ctx, docType, null, cloneDoc.lines);
        };
      }

      const resetTempBtn = body.querySelector('#btn-reset-temp-draft');
      if (resetTempBtn) {
        resetTempBtn.onclick = function () {
          clearTempDraft(docType);
          KhoUI.closeModal();
          ViewsDocs.openDocumentModal(ctx, docType, null, []);
        };
      }

      function collectPreparedData(requireApprovalValidation) {
        let cleanLines;
        if (docType === 'PN') {
          cleanLines = [];
          for (let i = 0; i < doc.lines.length; i++) {
            const ln = doc.lines[i];
            const hasSku = !!(ln.sku && ln.sku.trim());
            const hasName = !!(ln.name && ln.name.trim()) || !!(ln.altName && ln.altName.trim());
            if (!ln.productId && !hasSku && !hasName) continue;
            if (!ln.productId && hasSku && !hasName) {
              KhoUI.toast(`Dòng ${i + 1}: Vui lòng nhập Tên hàng cho mã mới "${ln.sku}".`, 'warning');
              return null;
            }
            cleanLines.push(ln);
          }
        } else {
          cleanLines = doc.lines.filter(function (ln) { return !!ln.productId; });
        }

        if (cleanLines.length === 0) {
          KhoUI.toast('Vui lòng nhập ít nhất 1 mặt hàng.', 'warning');
          return null;
        }

        const simState = JSON.parse(JSON.stringify(state));
        let createdNames = [];
        let createdWarehouses = [];
        let createdSuppliers = [];
        let createdReceivers = [];
        let candidate = Object.assign({}, doc, { lines: cleanLines });
        if (docType === 'PN') {
          if (!doc.warehouseId && !(doc.warehouseName && doc.warehouseName.trim())) {
            KhoUI.toast('Vui lòng chọn hoặc gõ tên Kho nhập chính.', 'warning');
            return null;
          }
          const mat = materializePNEntities(simState, doc, cleanLines);
          candidate = mat.doc;
          createdNames = mat.createdNames;
          createdWarehouses = mat.createdWarehouses;
          createdSuppliers = mat.createdSuppliers;
        } else if (docType === 'PX') {
          const matPx = materializePXEntities(simState, candidate);
          candidate = matPx.doc;
          createdReceivers = matPx.createdReceivers;
        }

        if (requireApprovalValidation) {
          const check = KhoEngine.validateDocumentMutation(simState, candidate, 'APPROVED');
          if (!check.ok) {
            KhoUI.toast(check.error, 'error');
            return null;
          }
        }

        return {
          simState: simState,
          candidate: candidate,
          createdNames: createdNames,
          createdWarehouses: createdWarehouses,
          createdSuppliers: createdSuppliers,
          createdReceivers: createdReceivers,
        };
      }

      function buildAutoSavedSuffix(prep) {
        const parts = [];
        if (prep.createdWarehouses.length > 0) parts.push(`${prep.createdWarehouses.length} kho mới (${prep.createdWarehouses.join(', ')})`);
        if (prep.createdSuppliers.length > 0) parts.push(`${prep.createdSuppliers.length} NCC mới`);
        if (prep.createdReceivers.length > 0) parts.push(`${prep.createdReceivers.length} người nhận mới`);
        if (prep.createdNames.length > 0) parts.push(`${prep.createdNames.length} mặt hàng mới`);
        return parts.length > 0 ? ` & tự lưu ${parts.join(', ')}` : '';
      }

      function syncAutoCreatedEntities(draft, prep, docNo) {
        if (docType === 'PN') {
          if (prep.createdWarehouses.length > 0) {
            draft.warehouses = prep.simState.warehouses;
            ctx.pushAudit(draft, 'TỰ THÊM KHO', 'WAREHOUSE', docNo, `Tự lưu kho mới từ ${docNo}: ${prep.createdWarehouses.join(', ')}`);
          }
          if (prep.createdSuppliers.length > 0) {
            draft.partners = prep.simState.partners;
            ctx.pushAudit(draft, 'TỰ THÊM NCC', 'PARTNER', docNo, `Tự lưu NCC mới từ ${docNo}: ${prep.createdSuppliers.join(', ')}`);
          }
          if (prep.createdNames.length > 0) {
            draft.products = prep.simState.products;
            ctx.pushAudit(draft, 'TỰ THÊM HÀNG', 'PRODUCT', docNo, `Tự lưu hàng mới từ ${docNo}: ${prep.createdNames.join(', ')}`);
          }
        } else if (docType === 'PX' && prep.createdReceivers.length > 0) {
          draft.partners = prep.simState.partners;
          ctx.pushAudit(draft, 'TỰ THÊM NGƯỜI NHẬN', 'PARTNER', docNo, `Tự lưu người nhận từ ${docNo}: ${prep.createdReceivers.join(', ')}`);
        }
      }

      const saveDraftBtn = footer.querySelector('#dm-save-draft');
      if (saveDraftBtn) {
        saveDraftBtn.onclick = function () {
          const prep = collectPreparedData(false);
          if (!prep) return;
          const toSave = Object.assign({}, prep.candidate, { status: 'DRAFT' });
          clearTempDraft(docType);
          KhoUI.closeModal();
          ctx.mutateState(function (draft) {
            syncAutoCreatedEntities(draft, prep, toSave.docNo);
            const exists = draft.documents.some(function (d) { return d.id === toSave.id; });
            if (exists) {
              draft.documents = draft.documents.map(function (d) { return d.id === toSave.id ? toSave : d; });
              ctx.pushAudit(draft, 'CẬP NHẬT NHÁP', docType, toSave.docNo, `Lưu nháp ${toSave.docNo} (${toSave.lines.length} dòng)`);
            } else {
              draft.documents.push(toSave);
              ctx.pushAudit(draft, 'TẠO NHÁP', docType, toSave.docNo, `Tạo nháp ${toSave.docNo} (${toSave.lines.length} dòng)`);
            }
          }, `Đã lưu nháp ${toSave.docNo}${buildAutoSavedSuffix(prep)}.`);
        };
      }

      const approveBtn = footer.querySelector('#dm-approve');
      if (approveBtn) {
        approveBtn.onclick = function () {
          const prep = collectPreparedData(true);
          if (!prep) return;
          const finalized = KhoEngine.prepareDocBeforeApprove(prep.simState, prep.candidate);
          clearTempDraft(docType);
          KhoUI.closeModal();
          ctx.mutateState(function (draft) {
            syncAutoCreatedEntities(draft, prep, finalized.docNo);
            const exists = draft.documents.some(function (d) { return d.id === finalized.id; });
            if (exists) {
              draft.documents = draft.documents.map(function (d) { return d.id === finalized.id ? finalized : d; });
            } else {
              draft.documents.push(finalized);
            }
            const extra = finalized.adjustmentDocNo ? ` (sinh phiếu ĐC ${finalized.adjustmentDocNo})` : '';
            ctx.pushAudit(
              draft,
              `DUYỆT ${docType}`,
              docType,
              finalized.docNo,
              `Duyệt ${meta.singular} ${finalized.docNo}${extra} (${finalized.lines.length} dòng)`
            );
          }, `Đã duyệt ${finalized.docNo}${buildAutoSavedSuffix(prep)}!`);
        };
      }
    }

    const bodyHTML = `
      ${renderHeaderFormHTML()}
      <div class="toolbar" style="margin-bottom:8px">
        <div class="toolbar-group">
          <span class="fw-700" style="font-size:13.5px">Chi tiết hàng hóa</span>
          ${restoredFromTemp ? `<span class="badge badge-info">Đã khôi phục nháp đang gõ</span>` : ''}
        </div>
        <div class="toolbar-group">
          ${restoredFromTemp ? `<button class="btn btn-xs" id="btn-reset-temp-draft">Làm mới phiếu</button>` : ''}
          ${!isLocked && docType === 'KK' ? `<button class="btn btn-sm" id="btn-kk-load-wh">${KhoIcons.svg('package', 14)} Nạp danh sách hàng hóa tại kho</button>` : ''}
          ${!isLocked ? `<button class="btn btn-sm btn-primary" id="btn-add-line">${KhoIcons.svg('plus', 14)} Thêm dòng</button>` : ''}
        </div>
      </div>
      <div id="doc-lines-holder">${renderLinesTableHTML()}</div>
      <div id="doc-totals-bar" style="margin-top:12px;text-align:right;font-size:13px">${computeModalTotalsHTML()}</div>
    `;

    const footerHTML = `
      <div class="toolbar-group">
        <button class="btn btn-sm" id="dm-print">${KhoIcons.svg('printer', 14)} In phiếu A4/A5</button>
        ${doc.status === 'APPROVED' ? `<button class="btn btn-sm btn-outline-danger" id="dm-cancel-approved">Hủy phiếu (Hoàn tồn)</button>` : ''}
        ${doc.status !== 'DRAFT' ? `<button class="btn btn-sm" id="dm-clone-draft">Nhân bản phiếu mới</button>` : ''}
      </div>
      <div class="toolbar-group">
        <button class="btn" id="dm-close">Đóng</button>
        ${!isLocked ? `<button class="btn" id="dm-save-draft">Lưu Nháp</button>` : ''}
        ${!isLocked ? `<button class="btn btn-success" id="dm-approve">${KhoIcons.svg('check', 14)} ${docType === 'KK' ? 'Duyệt & Cân bằng tồn' : 'Lưu & Duyệt phiếu'}</button>` : ''}
      </div>
    `;

    KhoUI.openModal({
      titleHTML: `${KhoIcons.svg(meta.icon, 17)}<span>${isNew ? 'Tạo ' + meta.singular + ' mới' : meta.singular + ': ' + e(doc.docNo)}</span> ${statusBadgeHTML(doc.status)}`,
      size: 'xl',
      bodyHTML: bodyHTML,
      footerHTML: footerHTML,
      onMount: bindModalBody,
    });
  };

  function renderAuditLogs(container, ctx) {
    const state = ctx.state;
    const e = KhoUtils.escapeHTML;
    const uiState = ctx.viewState.audit || (ctx.viewState.audit = { search: '', page: 1 });
    const searchNorm = KhoUtils.normalizeText(uiState.search || '');

    const logs = (state.auditLogs || [])
      .filter(function (lg) {
        if (!searchNorm) return true;
        const hay = KhoUtils.normalizeText(`${lg.actor} ${lg.action} ${lg.entityType} ${lg.entityCode} ${lg.summary}`);
        return hay.includes(searchNorm);
      })
      .slice()
      .sort(function (a, b) { return String(b.timestamp || '').localeCompare(String(a.timestamp || '')); });

    const auditPg = KhoUI.paginate(logs, uiState.page, 30);
    uiState.page = auditPg.page;

    container.innerHTML = `
      <div class="panel">
        <div class="panel-header">
          <h2 class="panel-title">${KhoIcons.svg('history', 17)}<span>Lịch sử thao tác hệ thống (${logs.length} bản ghi)</span></h2>
          <div class="search-wrap">
            ${KhoIcons.svg('search', 14)}
            <input class="input input-sm" id="audit-search" placeholder="Lọc người thao tác, số phiếu, hành động..." value="${e(uiState.search)}" style="width:270px" />
          </div>
        </div>
        <div class="panel-body">
          <div class="table-wrap">
            <table class="erp-table">
              <thead>
                <tr>
                  <th style="width:155px">Thời gian</th>
                  <th style="width:185px">Người thao tác</th>
                  <th style="width:145px">Hành động</th>
                  <th style="width:130px">Đối tượng / Phiếu</th>
                  <th>Nội dung chi tiết</th>
                </tr>
              </thead>
              <tbody>
                ${logs.length === 0 ? `
                  <tr><td colspan="5" class="tc muted" style="padding:24px">Chưa có lịch sử thao tác phù hợp.</td></tr>
                ` : auditPg.items.map(function (lg) {
                  return `
                    <tr>
                      <td class="muted">${KhoUtils.formatDateTimeVN(lg.timestamp)}</td>
                      <td class="fw-600">${e(lg.actor || 'Hệ thống')}</td>
                      <td><span class="badge badge-neutral">${e(lg.action)}</span></td>
                      <td class="mono fw-700">${e(lg.entityCode || lg.entityType || '—')}</td>
                      <td>${e(lg.summary)}</td>
                    </tr>`;
                }).join('')}
              </tbody>
            </table>
          </div>
          ${KhoUI.renderPagerHTML('audit-pager', auditPg)}
        </div>
      </div>`;

    KhoUI.bindPager(container, 'audit-pager', function (p) {
      uiState.page = p;
      ctx.rerender();
    });

    const inp = container.querySelector('#audit-search');
    if (inp) {
      inp.oninput = function () {
        uiState.search = inp.value;
        uiState.page = 1;
        ctx.rerenderKeepFocus('audit-search', inp.selectionStart);
      };
    }
  }

  ViewsDocs.renderAuditLogs = renderAuditLogs;
  global.KhoViewDocs = ViewsDocs;
})(typeof window !== 'undefined' ? window : globalThis);
