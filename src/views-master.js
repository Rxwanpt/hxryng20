/**
 * Phân hệ B: Danh mục chuẩn (Hàng hóa, Kho, Đối tượng NCC & Bộ phận nhận)
 * kèm Import nhanh danh sách hàng hóa & tồn đầu kỳ từ Excel (.xlsx / .csv).
 */
(function (global) {
  'use strict';

  const ViewsMaster = {};

  ViewsMaster.render = function (container, ctx, subMode) {
    const state = ctx.state;
    const ledger = ctx.ledger;
    const e = KhoUtils.escapeHTML;
    const uiState = ctx.viewState.master || (ctx.viewState.master = {
      tab: 'products',
      search: '',
      whFilter: 'ALL',
      partnerType: 'ALL',
      page: 1,
    });

    const activeTab = (subMode && subMode !== 'catalog') ? subMode : (uiState.tab || 'products');

    container.innerHTML = `
      <div class="subtabs" id="master-subtabs">
        <button class="subtab-btn ${activeTab === 'products' ? 'active' : ''}" data-mtab="products">Hàng hóa (${state.products.length})</button>
        <button class="subtab-btn ${activeTab === 'warehouses' ? 'active' : ''}" data-mtab="warehouses">Kho hàng (${state.warehouses.length})</button>
        <button class="subtab-btn ${activeTab === 'partners' ? 'active' : ''}" data-mtab="partners">NCC &amp; Người nhận (${state.partners.length})</button>
      </div>
      <div id="master-tab-body"></div>`;

    container.querySelectorAll('#master-subtabs [data-mtab]').forEach(function (btn) {
      btn.onclick = function () {
        uiState.tab = btn.getAttribute('data-mtab');
        ctx.rerender();
      };
    });

    const bodyEl = container.querySelector('#master-tab-body');
    if (activeTab === 'warehouses') {
      renderWarehouses(bodyEl, ctx, state, ledger, e);
    } else if (activeTab === 'partners') {
      renderPartners(bodyEl, ctx, state, uiState, e);
    } else {
      renderProducts(bodyEl, ctx, state, ledger, uiState, e);
    }
  };

  function renderProducts(container, ctx, state, ledger, uiState, e) {
    const warehousesById = {};
    (state.warehouses || []).forEach(function (w) { warehousesById[w.id] = w; });
    const searchNorm = KhoUtils.normalizeText(uiState.search || '');

    const filtered = (state.products || []).filter(function (p) {
      if (uiState.whFilter !== 'ALL' && p.defaultWarehouseId !== uiState.whFilter) return false;
      if (searchNorm) {
        const hay = KhoUtils.normalizeText(
          `${p.sku} ${p.name} ${p.unit} ${p.locationShelf || ''} ${p.locationBox || ''} ${p.locationNote || ''}`
        );
        if (!hay.includes(searchNorm)) return false;
      }
      return true;
    });

    const whOptions = ['<option value="ALL">Tất cả kho mặc định</option>']
      .concat((state.warehouses || []).map(function (w) {
        return `<option value="${e(w.id)}" ${uiState.whFilter === w.id ? 'selected' : ''}>${e(w.name)}</option>`;
      }))
      .join('');

    const prodPg = KhoUI.paginate(filtered, uiState.page, 30);
    uiState.page = prodPg.page;

    container.innerHTML = `
      <div class="panel">
        <div class="panel-header">
          <h2 class="panel-title">${KhoIcons.svg('package', 17)}<span>Danh mục Hàng hóa (${filtered.length}/${state.products.length})</span></h2>
          <div class="toolbar-group">
            <button class="btn btn-sm" id="btn-import-excel">${KhoIcons.svg('upload', 14)} Import Excel (.xlsx)</button>
            <button class="btn btn-primary btn-sm" id="btn-add-product">${KhoIcons.svg('plus', 14)} Thêm mặt hàng</button>
          </div>
        </div>
        <div class="panel-body">
          <div class="toolbar">
            <div class="toolbar-group">
              <div class="search-wrap">
                ${KhoIcons.svg('search', 14)}
                <input class="input input-sm" id="master-prod-search" placeholder="Mã hàng, tên hàng, kệ/hộp..." value="${e(uiState.search)}" style="width:240px" />
              </div>
              <select class="select select-sm" id="master-prod-wh" style="width:185px">${whOptions}</select>
            </div>
          </div>

          <div class="table-wrap">
            <table class="erp-table">
              <thead>
                <tr>
                  <th class="tc" style="width:42px">STT</th>
                  <th>Mã hàng</th>
                  <th>Tên hàng</th>
                  <th class="tc">ĐVT</th>
                  <th>Kho mặc định</th>
                  <th>Vị trí (Kệ - Hộp)</th>
                  <th class="tc">Trạng thái</th>
                  <th class="tr">Giá nhập TK</th>
                  <th class="tr">Tồn hiện tại</th>
                  <th class="tc" style="width:100px">Thao tác</th>
                </tr>
              </thead>
              <tbody>
                ${filtered.length === 0 ? `
                  <tr><td colspan="10" class="tc muted" style="padding:22px">Chưa có mặt hàng phù hợp.</td></tr>
                ` : prodPg.items.map(function (p, idx) {
                  const wh = warehousesById[p.defaultWarehouseId];
                  const stock = KhoEngine.getStockInfo(ledger, 'ALL', p.id);
                  const alert = KhoEngine.evaluateAlertStatus(p, stock.qty, state.settings);
                  return `
                    <tr>
                      <td class="tc muted">${prodPg.startIdx + idx + 1}</td>
                      <td><button class="sku-link" data-stockcard="${e(p.id)}">${e(p.sku)}</button></td>
                      <td class="fw-600" title="${e(p.note || '')}">${e(p.name)}</td>
                      <td class="tc">${e(p.unit)}</td>
                      <td>${e(wh ? wh.name : '—')}</td>
                      <td title="${e(p.locationNote || '')}">${e(KhoUtils.formatLocation(p))}</td>
                      <td class="tc">
                        <span class="badge ${alert.badgeClass}">${e(alert.label)}</span>
                      </td>
                      <td class="tr">${KhoUtils.formatMoney(p.refImportPrice || 0)}</td>
                      <td class="tr fw-700">${KhoUtils.formatQty(stock.qty)}</td>
                      <td class="tc">
                        <div class="toolbar-group" style="justify-content:center;gap:4px">
                          <button class="btn btn-xs" data-edit-prod="${e(p.id)}" title="Sửa">${KhoIcons.svg('edit', 13)}</button>
                          <button class="btn btn-xs btn-outline-danger" data-del-prod="${e(p.id)}" title="Xóa">${KhoIcons.svg('trash', 13)}</button>
                        </div>
                      </td>
                    </tr>`;
                }).join('')}
              </tbody>
            </table>
          </div>
          ${KhoUI.renderPagerHTML('master-prod-pager', prodPg)}
        </div>
      </div>`;

    KhoUI.bindPager(container, 'master-prod-pager', function (p) {
      uiState.page = p;
      ctx.rerender();
    });

    const searchInp = container.querySelector('#master-prod-search');
    if (searchInp) {
      searchInp.oninput = function () {
        uiState.search = searchInp.value;
        uiState.page = 1;
        ctx.rerenderKeepFocus('master-prod-search', searchInp.selectionStart);
      };
    }
    const whSel = container.querySelector('#master-prod-wh');
    if (whSel) {
      whSel.onchange = function () {
        uiState.whFilter = whSel.value;
        uiState.page = 1;
        ctx.rerender();
      };
    }

    container.querySelector('#btn-add-product').onclick = function () {
      openProductModal(ctx, null);
    };
    container.querySelector('#btn-import-excel').onclick = function () {
      openImportExcelModal(ctx);
    };
    container.querySelectorAll('[data-stockcard]').forEach(function (btn) {
      btn.onclick = function () { ctx.openStockCard(btn.getAttribute('data-stockcard'), 'ALL'); };
    });
    container.querySelectorAll('[data-edit-prod]').forEach(function (btn) {
      btn.onclick = function () {
        const prod = state.products.find(function (p) { return p.id === btn.getAttribute('data-edit-prod'); });
        if (prod) openProductModal(ctx, prod);
      };
    });
    container.querySelectorAll('[data-del-prod]').forEach(function (btn) {
      btn.onclick = async function () {
        const pid = btn.getAttribute('data-del-prod');
        const prod = state.products.find(function (p) { return p.id === pid; });
        if (!prod) return;
        const used = (state.documents || []).some(function (d) {
          return (d.lines || []).some(function (l) { return l.productId === pid; });
        });
        if (used) {
          KhoUI.toast(`Không thể xóa [${prod.sku}] vì đã phát sinh trong chứng từ kho.`, 'error');
          return;
        }
        const ok = await KhoUI.confirmDialog({
          title: 'Xóa mặt hàng',
          message: `Bạn chắc chắn muốn xóa mặt hàng "${prod.sku} - ${prod.name}" khỏi danh mục?`,
          danger: true,
          confirmText: 'Xóa mặt hàng',
        });
        if (!ok) return;
        ctx.mutateState(function (draft) {
          draft.products = draft.products.filter(function (p) { return p.id !== pid; });
          ctx.pushAudit(draft, 'XÓA HÀNG HÓA', 'PRODUCT', prod.sku, `Xóa mặt hàng ${prod.sku} - ${prod.name}`);
        }, 'Đã xóa mặt hàng.');
      };
    });
  }

  function openProductModal(ctx, existing) {
    const e = KhoUtils.escapeHTML;
    const state = ctx.state;
    const isEdit = !!existing;
    const globalMin = (state.settings && state.settings.defaultMinStock !== undefined) ? Number(state.settings.defaultMinStock) : 3;
    const globalDefs = KhoEngine.defaultThresholdsForMin(globalMin);
    const p = existing || {
      sku: '',
      name: '',
      unit: 'Cái',
      customThreshold: false,
      minStock: globalDefs.minStock,
      warningStock: globalDefs.warningStock,
      criticalStock: globalDefs.criticalStock,
      defaultWarehouseId: (state.warehouses[0] && state.warehouses[0].id) || '',
      locationShelf: '',
      locationBox: '',
      locationNote: '',
      refImportPrice: 0,
      note: '',
    };

    const whOpts = (state.warehouses || []).map(function (w) {
      return `<option value="${e(w.id)}" ${p.defaultWarehouseId === w.id ? 'selected' : ''}>${e(w.name)}</option>`;
    }).join('');

    KhoUI.openModal({
      titleHTML: `${KhoIcons.svg('package', 17)}<span>${isEdit ? 'Sửa Hàng hóa: ' + e(p.sku) : 'Thêm Mặt hàng'}</span>`,
      size: 'lg',
      bodyHTML: `
        <form id="prod-form" class="form-grid" onsubmit="return false">
          <div class="field">
            <label class="field-label">Mã hàng *</label>
            <input class="input mono" id="pf-sku" value="${e(p.sku)}" placeholder="VT-LOC-09" required />
          </div>
          <div class="field">
            <label class="field-label">Tên hàng *</label>
            <input class="input" id="pf-name" value="${e(p.name)}" required />
          </div>
          <div class="field">
            <label class="field-label">ĐVT *</label>
            <input class="input" id="pf-unit" list="unit-suggestions" value="${e(p.unit)}" required />
            <datalist id="unit-suggestions">
              <option value="Cái"/><option value="Bộ"/><option value="Lít"/><option value="Can"/>
              <option value="Hộp"/><option value="Thùng"/><option value="Sợi"/><option value="Vòng"/>
              <option value="Đôi"/><option value="Kg"/><option value="Mét"/><option value="Cuộn"/>
            </datalist>
          </div>
          <div class="field">
            <label class="field-label">Kho mặc định *</label>
            <select class="select" id="pf-wh">${whOpts}</select>
          </div>
          <div class="field">
            <label class="field-label">Kệ hàng</label>
            <input class="input" id="pf-shelf" value="${e(p.locationShelf || '')}" placeholder="Kệ A1" />
          </div>
          <div class="field">
            <label class="field-label">Hộp / Ngăn</label>
            <input class="input" id="pf-box" value="${e(p.locationBox || '')}" placeholder="Hộp B2" />
          </div>
          <div class="field">
            <label class="field-label">Giá nhập tham khảo (đ)</label>
            <input class="input num" type="number" min="0" step="1000" id="pf-price" value="${Number(p.refImportPrice) || 0}" />
          </div>
          <div class="field">
            <label class="field-label">Ghi chú</label>
            <input class="input" id="pf-note" value="${e(p.note || '')}" />
          </div>

          <details style="grid-column:1 / -1;border-top:1px solid var(--border);padding-top:10px" ${p.customThreshold ? 'open' : ''}>
            <summary style="cursor:pointer;font-size:12.5px;font-weight:600;color:var(--text-muted)">Tùy chọn thêm</summary>
            <div class="form-grid" style="margin-top:10px">
              <div class="field" style="grid-column:1 / -1">
                <label style="display:inline-flex;align-items:center;gap:6px;font-size:12.5px;font-weight:600;cursor:pointer">
                  <input type="checkbox" id="pf-custom-th" ${p.customThreshold ? 'checked' : ''} />
                  <span>Đặt ngưỡng cảnh báo riêng cho mã này</span>
                </label>
              </div>
              <div class="field">
                <label class="field-label">Mức an toàn (Xanh ≥)</label>
                <input class="input num" type="number" min="0" step="any" id="pf-min" value="${p.minStock ?? globalDefs.minStock}" ${p.customThreshold ? '' : 'disabled'} />
              </div>
              <div class="field">
                <label class="field-label">Sắp hết (Vàng ≤)</label>
                <input class="input num" type="number" min="0" step="any" id="pf-warn" value="${p.warningStock ?? globalDefs.warningStock}" ${p.customThreshold ? '' : 'disabled'} />
              </div>
              <div class="field">
                <label class="field-label">Cần nhập (Đỏ ≤)</label>
                <input class="input num" type="number" min="0" step="any" id="pf-crit" value="${p.criticalStock ?? globalDefs.criticalStock}" ${p.customThreshold ? '' : 'disabled'} />
              </div>
              <div class="field">
                <label class="field-label">Mô tả vị trí</label>
                <input class="input" id="pf-locnote" value="${e(p.locationNote || '')}" />
              </div>
            </div>
          </details>
        </form>`,
      footerHTML: `
        <div></div>
        <div class="toolbar-group">
          <button class="btn" id="pf-cancel">Hủy</button>
          <button class="btn btn-primary" id="pf-save">${isEdit ? 'Lưu thay đổi' : 'Thêm mặt hàng'}</button>
        </div>`,
      onMount: function (body, footer) {
        const customCb = body.querySelector('#pf-custom-th');
        const minInp = body.querySelector('#pf-min');
        const warnInp = body.querySelector('#pf-warn');
        const critInp = body.querySelector('#pf-crit');
        let touchedSub = false;

        customCb.onchange = function () {
          const on = customCb.checked;
          minInp.disabled = !on;
          warnInp.disabled = !on;
          critInp.disabled = !on;
        };
        warnInp.oninput = function () { touchedSub = true; };
        critInp.oninput = function () { touchedSub = true; };
        minInp.oninput = function () {
          if (!touchedSub) {
            const def = KhoEngine.defaultThresholdsForMin(minInp.value);
            warnInp.value = def.warningStock;
            critInp.value = def.criticalStock;
          }
        };

        footer.querySelector('#pf-cancel').onclick = KhoUI.closeModal;
        footer.querySelector('#pf-save').onclick = function () {
          const sku = body.querySelector('#pf-sku').value.trim();
          const name = body.querySelector('#pf-name').value.trim();
          const unit = body.querySelector('#pf-unit').value.trim() || 'Cái';
          const whId = body.querySelector('#pf-wh').value;
          const refPrice = Math.max(0, Math.round(Number(body.querySelector('#pf-price').value) || 0));
          const customThreshold = customCb.checked;
          const minStock = customThreshold ? Math.max(0, Number(minInp.value) || 0) : globalDefs.minStock;
          const warningStock = customThreshold ? Math.max(0, Number(warnInp.value) || 0) : globalDefs.warningStock;
          const criticalStock = customThreshold ? Math.max(0, Number(critInp.value) || 0) : globalDefs.criticalStock;

          if (!sku || !name) {
            KhoUI.toast('Vui lòng nhập Mã hàng và Tên hàng.', 'warning');
            return;
          }
          const dup = state.products.find(function (other) {
            return other.id !== (existing && existing.id) &&
              String(other.sku || '').trim().toUpperCase() === sku.toUpperCase();
          });
          if (dup) {
            KhoUI.toast(`Mã hàng "${sku}" đã tồn tại (${dup.name}).`, 'error');
            return;
          }
          if (customThreshold && (criticalStock > warningStock || warningStock > minStock)) {
            KhoUI.toast('Ngưỡng phải thỏa: Cần nhập ≤ Sắp hết ≤ Mức an toàn.', 'warning');
            return;
          }

          const payload = {
            id: isEdit ? existing.id : KhoUtils.uid('pr'),
            sku: sku,
            name: name,
            unit: unit,
            customThreshold: customThreshold,
            minStock: minStock,
            warningStock: warningStock,
            criticalStock: criticalStock,
            defaultWarehouseId: whId,
            locationShelf: body.querySelector('#pf-shelf').value.trim(),
            locationBox: body.querySelector('#pf-box').value.trim(),
            locationNote: body.querySelector('#pf-locnote').value.trim(),
            refImportPrice: refPrice,
            note: body.querySelector('#pf-note').value.trim(),
          };

          KhoUI.closeModal();
          ctx.mutateState(function (draft) {
            if (isEdit) {
              draft.products = draft.products.map(function (item) { return item.id === payload.id ? payload : item; });
              ctx.pushAudit(draft, 'CẬP NHẬT HÀNG HÓA', 'PRODUCT', payload.sku, `Cập nhật ${payload.sku} - ${payload.name}`);
            } else {
              draft.products.push(payload);
              ctx.pushAudit(draft, 'THÊM HÀNG HÓA', 'PRODUCT', payload.sku, `Thêm mới ${payload.sku} - ${payload.name}`);
            }
          }, isEdit ? 'Đã cập nhật hàng hóa.' : 'Đã thêm mặt hàng mới.');
        };
      },
    });
  }

  function openImportExcelModal(ctx) {
    const e = KhoUtils.escapeHTML;
    let parsedRows = [];

    KhoUI.openModal({
      titleHTML: `${KhoIcons.svg('fileSpreadsheet', 17)}<span>Import Hàng hóa & Tồn đầu kỳ (.xlsx / .csv)</span>`,
      size: 'xl',
      bodyHTML: `
        <div class="toolbar">
          <div class="toolbar-group">
            <button class="btn btn-sm" id="imp-dl-template">${KhoIcons.svg('download', 14)} Tải file mẫu Excel (.xlsx)</button>
            <label class="btn btn-primary btn-sm" style="cursor:pointer">
              ${KhoIcons.svg('upload', 14)} Chọn file .xlsx / .csv
              <input type="file" id="imp-file-input" accept=".xlsx,.csv" style="display:none" />
            </label>
          </div>
          <div class="toolbar-group">
            <label class="field-label" style="display:inline-flex;align-items:center;gap:6px;cursor:pointer">
              <input type="checkbox" id="imp-update-dup" /> Cập nhật nếu Mã hàng đã tồn tại
            </label>
          </div>
        </div>
        <div id="imp-preview-area">
          <div class="muted tc" style="padding:30px;border:1px dashed var(--border-strong);border-radius:8px">
            Chưa có file được chọn. Hỗ trợ định dạng <strong>.xlsx</strong> (Excel hiện đại) và <strong>.csv</strong> (UTF-8).
          </div>
        </div>`,
      footerHTML: `
        <div id="imp-summary" class="muted" style="font-size:12px">Chờ nạp dữ liệu...</div>
        <div class="toolbar-group">
          <button class="btn" id="imp-cancel">Đóng</button>
          <button class="btn btn-success" id="imp-commit" disabled>${KhoIcons.svg('check', 14)} Xác nhận Import vào Kho</button>
        </div>`,
      onMount: function (body, footer) {
        const previewEl = body.querySelector('#imp-preview-area');
        const summaryEl = footer.querySelector('#imp-summary');
        const commitBtn = footer.querySelector('#imp-commit');

        body.querySelector('#imp-dl-template').onclick = function () {
          KhoXlsx.downloadImportTemplate(ctx.state.warehouses);
          KhoUI.toast('Đã tải xuống file Excel mẫu!', 'success');
        };

        footer.querySelector('#imp-cancel').onclick = KhoUI.closeModal;

        body.querySelector('#imp-file-input').onchange = async function (ev) {
          const file = ev.target.files && ev.target.files[0];
          if (!file) return;
          try {
            const rawRows = await KhoXlsx.readSpreadsheetFile(file);
            parsedRows = KhoXlsx.mapProductImportRows(rawRows, ctx.state.products, ctx.state.warehouses);
            const errCount = parsedRows.filter(function (r) { return r.errors.length > 0; }).length;
            const openCount = parsedRows.filter(function (r) { return r.errors.length === 0 && r.openQty > 0; }).length;

            summaryEl.textContent = `Đọc được ${parsedRows.length} dòng (${errCount} dòng lỗi, ${openCount} dòng có SL tồn đầu kỳ).`;
            commitBtn.disabled = parsedRows.filter(function (r) { return r.errors.length === 0; }).length === 0;

            previewEl.innerHTML = `
              <div class="table-wrap" style="max-height:360px">
                <table class="erp-table">
                  <thead>
                    <tr>
                      <th>Dòng</th>
                      <th>Mã hàng</th>
                      <th>Tên hàng</th>
                      <th>ĐVT</th>
                      <th>Kho mặc định</th>
                      <th>Vị trí</th>
                      <th class="tr">Tồn tối thiểu</th>
                      <th class="tr">SL tồn đầu</th>
                      <th class="tr">ĐG tồn đầu</th>
                      <th>Trạng thái đọc</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${parsedRows.map(function (r) {
                      const badge = r.errors.length > 0
                        ? `<span class="badge badge-danger">${e(r.errors.join(', '))}</span>`
                        : r.existsInCatalog
                        ? '<span class="badge badge-warning">Đã có mã này</span>'
                        : '<span class="badge badge-success">Mới • Hợp lệ</span>';
                      return `
                        <tr>
                          <td class="tc">${r.rowNum}</td>
                          <td class="mono fw-700">${e(r.sku)}</td>
                          <td>${e(r.name)}</td>
                          <td class="tc">${e(r.unit)}</td>
                          <td>${e(r.warehouseName)}</td>
                          <td>${e([r.locationShelf, r.locationBox].filter(Boolean).join(' - ') || '—')}</td>
                          <td class="tr">${KhoUtils.formatQty(r.minStock)}</td>
                          <td class="tr fw-700">${KhoUtils.formatQty(r.openQty)}</td>
                          <td class="tr">${KhoUtils.formatMoney(r.openPrice)}</td>
                          <td>${badge}</td>
                        </tr>`;
                    }).join('')}
                  </tbody>
                </table>
              </div>`;
          } catch (err) {
            KhoUI.toast(err.message || 'Không thể đọc file Excel.', 'error');
          }
        };

        commitBtn.onclick = function () {
          const updateDup = body.querySelector('#imp-update-dup').checked;
          const validRows = parsedRows.filter(function (r) { return r.errors.length === 0; });
          if (validRows.length === 0) return;

          KhoUI.closeModal();
          ctx.mutateState(function (draft) {
            let added = 0;
            let updated = 0;
            const openingByWh = {};

            validRows.forEach(function (r) {
              let productId = r.existingId;
              if (r.existsInCatalog) {
                if (updateDup) {
                  draft.products = draft.products.map(function (p) {
                    if (p.id !== r.existingId) return p;
                    return Object.assign({}, p, {
                      name: r.name,
                      unit: r.unit,
                      minStock: r.minStock,
                      warningStock: r.warningStock,
                      criticalStock: r.criticalStock,
                      defaultWarehouseId: r.defaultWarehouseId || p.defaultWarehouseId,
                      locationShelf: r.locationShelf,
                      locationBox: r.locationBox,
                      locationNote: r.locationNote,
                      refImportPrice: r.refImportPrice || p.refImportPrice,
                    });
                  });
                  updated++;
                }
              } else {
                productId = KhoUtils.uid('pr');
                draft.products.push({
                  id: productId,
                  sku: r.sku,
                  name: r.name,
                  unit: r.unit,
                  minStock: r.minStock,
                  warningStock: r.warningStock,
                  criticalStock: r.criticalStock,
                  defaultWarehouseId: r.defaultWarehouseId,
                  locationShelf: r.locationShelf,
                  locationBox: r.locationBox,
                  locationNote: r.locationNote,
                  refImportPrice: r.refImportPrice,
                  note: 'Import từ Excel',
                });
                added++;
              }

              if (r.openQty > 0 && productId && (!r.existsInCatalog || updateDup)) {
                const whId = r.defaultWarehouseId || (draft.warehouses[0] && draft.warehouses[0].id);
                if (whId) {
                  if (!openingByWh[whId]) openingByWh[whId] = [];
                  openingByWh[whId].push({
                    id: KhoUtils.uid('ln'),
                    productId: productId,
                    qty: r.openQty,
                    unitPrice: r.openPrice,
                    total: Math.round(r.openQty * r.openPrice),
                    note: 'Tồn đầu kỳ từ Excel',
                    warehouseId: whId,
                    locationText: [r.locationShelf, r.locationBox].filter(Boolean).join(' - '),
                  });
                }
              }
            });

            const today = KhoUtils.todayISO();
            let pnCreated = 0;
            Object.keys(openingByWh).forEach(function (whId) {
              const pnNo = KhoUtils.generateDocNo('PN', today, draft.documents);
              draft.documents.push({
                id: KhoUtils.uid('doc'),
                type: 'PN',
                docNo: pnNo,
                docDate: today,
                supplierId: '',
                warehouseId: whId,
                status: 'APPROVED',
                note: 'Nhập tồn đầu kỳ từ file Excel',
                createdBy: draft.settings.currentOperator,
                createdAt: new Date().toISOString(),
                approvedAt: new Date().toISOString(),
                lines: openingByWh[whId],
              });
              pnCreated++;
            });

            ctx.pushAudit(
              draft,
              'IMPORT EXCEL',
              'PRODUCT',
              'EXCEL',
              `Thêm mới ${added} mã, cập nhật ${updated} mã, tạo ${pnCreated} phiếu nhập tồn đầu kỳ`
            );
          }, 'Import dữ liệu từ Excel thành công!');
        };
      },
    });
  }

  function renderWarehouses(container, ctx, state, ledger, e) {
    // Tính tổng SL & giá trị tồn theo từng kho
    const whStats = {};
    (state.warehouses || []).forEach(function (w) {
      whStats[w.id] = { skuSet: {}, qty: 0, value: 0 };
    });
    Object.keys(ledger.balances).forEach(function (key) {
      const b = ledger.balances[key];
      if (!whStats[b.warehouseId]) whStats[b.warehouseId] = { skuSet: {}, qty: 0, value: 0 };
      if (b.qty > 0) {
        whStats[b.warehouseId].skuSet[b.productId] = true;
        whStats[b.warehouseId].qty += b.qty;
        whStats[b.warehouseId].value += b.value;
      }
    });

    container.innerHTML = `
      <div class="panel">
        <div class="panel-header">
          <h2 class="panel-title">${KhoIcons.svg('warehouse', 17)}<span>Danh mục Kho hàng (${state.warehouses.length})</span></h2>
          <button class="btn btn-primary btn-sm" id="btn-add-wh">${KhoIcons.svg('plus', 14)} Thêm kho mới</button>
        </div>
        <div class="panel-body">
          <div class="table-wrap">
            <table class="erp-table">
              <thead>
                <tr>
                  <th class="tc" style="width:42px">STT</th>
                  <th>Mã kho</th>
                  <th>Tên kho</th>
                  <th>Địa chỉ / Khu vực</th>
                  <th>Thủ kho phụ trách</th>
                  <th class="tr">Số mặt hàng đang tồn</th>
                  <th class="tr">Tổng SL tồn</th>
                  <th class="tr">Giá trị tồn kho</th>
                  <th class="tc">Thao tác</th>
                </tr>
              </thead>
              <tbody>
                ${state.warehouses.map(function (w, idx) {
                  const st = whStats[w.id] || { skuSet: {}, qty: 0, value: 0 };
                  return `
                    <tr>
                      <td class="tc muted">${idx + 1}</td>
                      <td class="mono fw-700">${e(w.code)}</td>
                      <td>
                        <div class="fw-600">${e(w.name)}</div>
                        ${w.note ? `<div class="muted" style="font-size:11.5px">${e(w.note)}</div>` : ''}
                      </td>
                      <td>${e(w.address || '—')}</td>
                      <td>${e(w.manager || '—')}</td>
                      <td class="tr fw-600">${Object.keys(st.skuSet).length}</td>
                      <td class="tr fw-600">${KhoUtils.formatQty(st.qty)}</td>
                      <td class="tr fw-700">${KhoUtils.formatMoney(st.value)} đ</td>
                      <td class="tc">
                        <div class="toolbar-group" style="justify-content:center;gap:4px">
                          <button class="btn btn-xs" data-edit-wh="${e(w.id)}">${KhoIcons.svg('edit', 13)}</button>
                          <button class="btn btn-xs btn-outline-danger" data-del-wh="${e(w.id)}">${KhoIcons.svg('trash', 13)}</button>
                        </div>
                      </td>
                    </tr>`;
                }).join('')}
              </tbody>
            </table>
          </div>
        </div>
      </div>`;

    container.querySelector('#btn-add-wh').onclick = function () { openWarehouseModal(ctx, null); };
    container.querySelectorAll('[data-edit-wh]').forEach(function (btn) {
      btn.onclick = function () {
        const w = state.warehouses.find(function (x) { return x.id === btn.getAttribute('data-edit-wh'); });
        if (w) openWarehouseModal(ctx, w);
      };
    });
    container.querySelectorAll('[data-del-wh]').forEach(function (btn) {
      btn.onclick = async function () {
        const wid = btn.getAttribute('data-del-wh');
        const w = state.warehouses.find(function (x) { return x.id === wid; });
        if (!w) return;
        const used = (state.documents || []).some(function (d) {
          return d.warehouseId === wid || d.fromWarehouseId === wid || d.toWarehouseId === wid ||
            (d.lines || []).some(function (l) { return l.warehouseId === wid; });
        }) || (state.products || []).some(function (p) { return p.defaultWarehouseId === wid; });
        if (used) {
          KhoUI.toast(`Không thể xóa [${w.name}] vì đang gắn với hàng hóa hoặc chứng từ.`, 'error');
          return;
        }
        const ok = await KhoUI.confirmDialog({
          title: 'Xóa kho',
          message: `Bạn muốn xóa kho "${w.name}"?`,
          danger: true,
          confirmText: 'Xóa kho',
        });
        if (!ok) return;
        ctx.mutateState(function (draft) {
          draft.warehouses = draft.warehouses.filter(function (x) { return x.id !== wid; });
          ctx.pushAudit(draft, 'XÓA KHO', 'WAREHOUSE', w.code, `Xóa kho ${w.name}`);
        }, 'Đã xóa kho.');
      };
    });
  }

  function openWarehouseModal(ctx, existing) {
    const e = KhoUtils.escapeHTML;
    const isEdit = !!existing;
    const w = existing || { code: '', name: '', address: '', manager: '', note: '', active: true };

    KhoUI.openModal({
      titleHTML: `${KhoIcons.svg('warehouse', 17)}<span>${isEdit ? 'Chỉnh sửa Kho: ' + e(w.name) : 'Thêm Kho mới'}</span>`,
      bodyHTML: `
        <form class="form-grid" onsubmit="return false">
          <div class="field">
            <label class="field-label">Mã kho *</label>
            <input class="input mono" id="whf-code" value="${e(w.code)}" placeholder="VD: KHO-PHU" />
          </div>
          <div class="field">
            <label class="field-label">Tên kho *</label>
            <input class="input" id="whf-name" value="${e(w.name)}" placeholder="VD: Kho Phụ Tùng 2" />
          </div>
          <div class="field">
            <label class="field-label">Địa chỉ / Vị trí</label>
            <input class="input" id="whf-addr" value="${e(w.address || '')}" />
          </div>
          <div class="field">
            <label class="field-label">Thủ kho phụ trách</label>
            <input class="input" id="whf-mgr" value="${e(w.manager || '')}" />
          </div>
          <div class="field" style="grid-column:1 / -1">
            <label class="field-label">Ghi chú</label>
            <input class="input" id="whf-note" value="${e(w.note || '')}" />
          </div>
        </form>`,
      footerHTML: `
        <div></div>
        <div class="toolbar-group">
          <button class="btn" id="whf-cancel">Hủy</button>
          <button class="btn btn-primary" id="whf-save">${isEdit ? 'Lưu thay đổi' : 'Thêm kho'}</button>
        </div>`,
      onMount: function (body, footer) {
        footer.querySelector('#whf-cancel').onclick = KhoUI.closeModal;
        footer.querySelector('#whf-save').onclick = function () {
          const code = body.querySelector('#whf-code').value.trim();
          const name = body.querySelector('#whf-name').value.trim();
          if (!code || !name) {
            KhoUI.toast('Vui lòng nhập Mã kho và Tên kho.', 'warning');
            return;
          }
          const dup = ctx.state.warehouses.find(function (other) {
            return other.id !== (existing && existing.id) && other.code.toUpperCase() === code.toUpperCase();
          });
          if (dup) {
            KhoUI.toast(`Mã kho "${code}" đã tồn tại.`, 'error');
            return;
          }
          const payload = {
            id: isEdit ? existing.id : KhoUtils.uid('wh'),
            code: code,
            name: name,
            address: body.querySelector('#whf-addr').value.trim(),
            manager: body.querySelector('#whf-mgr').value.trim(),
            note: body.querySelector('#whf-note').value.trim(),
            active: true,
          };
          KhoUI.closeModal();
          ctx.mutateState(function (draft) {
            if (isEdit) {
              draft.warehouses = draft.warehouses.map(function (x) { return x.id === payload.id ? payload : x; });
              ctx.pushAudit(draft, 'CẬP NHẬT KHO', 'WAREHOUSE', payload.code, `Cập nhật kho ${payload.name}`);
            } else {
              draft.warehouses.push(payload);
              ctx.pushAudit(draft, 'THÊM KHO', 'WAREHOUSE', payload.code, `Thêm kho ${payload.name}`);
            }
          }, isEdit ? 'Đã cập nhật kho.' : 'Đã thêm kho mới.');
        };
      },
    });
  }

  function renderPartners(container, ctx, state, uiState, e) {
    const searchNorm = KhoUtils.normalizeText(uiState.search || '');
    const filtered = (state.partners || []).filter(function (pt) {
      if (uiState.partnerType !== 'ALL' && pt.type !== uiState.partnerType) return false;
      if (searchNorm) {
        const hay = KhoUtils.normalizeText(`${pt.code} ${pt.name} ${pt.contactPerson || ''} ${pt.departmentOrAddress || ''} ${pt.phone || ''}`);
        if (!hay.includes(searchNorm)) return false;
      }
      return true;
    });

    const supCount = state.partners.filter(function (p) { return p.type === 'SUPPLIER'; }).length;
    const recCount = state.partners.filter(function (p) { return p.type === 'RECEIVER'; }).length;

    container.innerHTML = `
      <div class="panel">
        <div class="panel-header">
          <h2 class="panel-title">${KhoIcons.svg('users', 17)}<span>Đối tượng: Nhà cung cấp & Bộ phận / Người nhận</span></h2>
          <button class="btn btn-primary btn-sm" id="btn-add-partner">${KhoIcons.svg('plus', 14)} Thêm đối tượng</button>
        </div>
        <div class="panel-body">
          <div class="toolbar">
            <div class="filter-pills" id="pt-filter-pills">
              <button class="pill-btn ${uiState.partnerType === 'ALL' ? 'active' : ''}" data-pt="ALL">Tất cả (${state.partners.length})</button>
              <button class="pill-btn ${uiState.partnerType === 'SUPPLIER' ? 'active' : ''}" data-pt="SUPPLIER">Nhà cung cấp (${supCount})</button>
              <button class="pill-btn ${uiState.partnerType === 'RECEIVER' ? 'active' : ''}" data-pt="RECEIVER">Bộ phận / Người nhận (${recCount})</button>
            </div>
            <div class="search-wrap">
              ${KhoIcons.svg('search', 14)}
              <input class="input input-sm" id="pt-search" placeholder="Tìm mã, tên, người liên hệ..." value="${e(uiState.search)}" style="width:240px" />
            </div>
          </div>

          <div class="table-wrap">
            <table class="erp-table">
              <thead>
                <tr>
                  <th class="tc" style="width:42px">STT</th>
                  <th>Mã</th>
                  <th>Phân loại</th>
                  <th>Tên Nhà cung cấp / Bộ phận nhận</th>
                  <th>Người liên hệ</th>
                  <th>Điện thoại</th>
                  <th>Địa chỉ / Phân xưởng</th>
                  <th class="tc">Thao tác</th>
                </tr>
              </thead>
              <tbody>
                ${filtered.length === 0 ? `
                  <tr><td colspan="8" class="tc muted" style="padding:24px">Không có đối tượng phù hợp.</td></tr>
                ` : filtered.map(function (pt, idx) {
                  const badge = pt.type === 'SUPPLIER'
                    ? '<span class="badge badge-info">Nhà cung cấp</span>'
                    : '<span class="badge badge-success">Bộ phận / Người nhận</span>';
                  return `
                    <tr>
                      <td class="tc muted">${idx + 1}</td>
                      <td class="mono fw-700">${e(pt.code)}</td>
                      <td>${badge}</td>
                      <td>
                        <div class="fw-600">${e(pt.name)}</div>
                        ${pt.note ? `<div class="muted" style="font-size:11.5px">${e(pt.note)}</div>` : ''}
                      </td>
                      <td>${e(pt.contactPerson || '—')}</td>
                      <td>${e(pt.phone || '—')}</td>
                      <td>${e(pt.departmentOrAddress || '—')}</td>
                      <td class="tc">
                        <div class="toolbar-group" style="justify-content:center;gap:4px">
                          <button class="btn btn-xs" data-edit-pt="${e(pt.id)}">${KhoIcons.svg('edit', 13)}</button>
                          <button class="btn btn-xs btn-outline-danger" data-del-pt="${e(pt.id)}">${KhoIcons.svg('trash', 13)}</button>
                        </div>
                      </td>
                    </tr>`;
                }).join('')}
              </tbody>
            </table>
          </div>
        </div>
      </div>`;

    container.querySelectorAll('#pt-filter-pills [data-pt]').forEach(function (btn) {
      btn.onclick = function () {
        uiState.partnerType = btn.getAttribute('data-pt');
        ctx.rerender();
      };
    });
    const searchInp = container.querySelector('#pt-search');
    if (searchInp) {
      searchInp.oninput = function () {
        uiState.search = searchInp.value;
        ctx.rerenderKeepFocus('pt-search', searchInp.selectionStart);
      };
    }
    container.querySelector('#btn-add-partner').onclick = function () { openPartnerModal(ctx, null); };
    container.querySelectorAll('[data-edit-pt]').forEach(function (btn) {
      btn.onclick = function () {
        const pt = state.partners.find(function (x) { return x.id === btn.getAttribute('data-edit-pt'); });
        if (pt) openPartnerModal(ctx, pt);
      };
    });
    container.querySelectorAll('[data-del-pt]').forEach(function (btn) {
      btn.onclick = async function () {
        const pid = btn.getAttribute('data-del-pt');
        const pt = state.partners.find(function (x) { return x.id === pid; });
        if (!pt) return;
        const used = (state.documents || []).some(function (d) {
          return d.supplierId === pid || d.receiverId === pid;
        });
        if (used) {
          KhoUI.toast(`Không thể xóa [${pt.name}] vì đã gắn trên chứng từ Nhập/Xuất.`, 'error');
          return;
        }
        const ok = await KhoUI.confirmDialog({
          title: 'Xóa đối tượng',
          message: `Bạn muốn xóa "${pt.name}"?`,
          danger: true,
          confirmText: 'Xóa',
        });
        if (!ok) return;
        ctx.mutateState(function (draft) {
          draft.partners = draft.partners.filter(function (x) { return x.id !== pid; });
          ctx.pushAudit(draft, 'XÓA ĐỐI TƯỢNG', 'PARTNER', pt.code, `Xóa đối tượng ${pt.name}`);
        }, 'Đã xóa đối tượng.');
      };
    });
  }

  function openPartnerModal(ctx, existing) {
    const e = KhoUtils.escapeHTML;
    const isEdit = !!existing;
    const pt = existing || {
      code: '',
      type: 'SUPPLIER',
      name: '',
      contactPerson: '',
      phone: '',
      departmentOrAddress: '',
      note: '',
    };

    KhoUI.openModal({
      titleHTML: `${KhoIcons.svg('users', 17)}<span>${isEdit ? 'Cập nhật Đối tượng' : 'Thêm Nhà cung cấp / Bộ phận nhận'}</span>`,
      bodyHTML: `
        <form class="form-grid" onsubmit="return false">
          <div class="field">
            <label class="field-label">Phân loại *</label>
            <select class="select" id="ptf-type">
              <option value="SUPPLIER" ${pt.type === 'SUPPLIER' ? 'selected' : ''}>Nhà cung cấp</option>
              <option value="RECEIVER" ${pt.type === 'RECEIVER' ? 'selected' : ''}>Bộ phận / Người nhận hàng</option>
            </select>
          </div>
          <div class="field">
            <label class="field-label">Mã đối tượng *</label>
            <input class="input mono" id="ptf-code" value="${e(pt.code)}" placeholder="VD: NCC-04 hoặc BP-SX2" />
          </div>
          <div class="field" style="grid-column:1 / -1">
            <label class="field-label">Tên Nhà cung cấp / Bộ phận / Người nhận *</label>
            <input class="input" id="ptf-name" value="${e(pt.name)}" />
          </div>
          <div class="field">
            <label class="field-label">Người liên hệ</label>
            <input class="input" id="ptf-contact" value="${e(pt.contactPerson || '')}" />
          </div>
          <div class="field">
            <label class="field-label">Điện thoại / Số nội bộ</label>
            <input class="input" id="ptf-phone" value="${e(pt.phone || '')}" />
          </div>
          <div class="field" style="grid-column:1 / -1">
            <label class="field-label">Địa chỉ / Phân xưởng</label>
            <input class="input" id="ptf-addr" value="${e(pt.departmentOrAddress || '')}" />
          </div>
          <div class="field" style="grid-column:1 / -1">
            <label class="field-label">Ghi chú</label>
            <input class="input" id="ptf-note" value="${e(pt.note || '')}" />
          </div>
        </form>`,
      footerHTML: `
        <div></div>
        <div class="toolbar-group">
          <button class="btn" id="ptf-cancel">Hủy</button>
          <button class="btn btn-primary" id="ptf-save">${isEdit ? 'Lưu thay đổi' : 'Thêm đối tượng'}</button>
        </div>`,
      onMount: function (body, footer) {
        footer.querySelector('#ptf-cancel').onclick = KhoUI.closeModal;
        footer.querySelector('#ptf-save').onclick = function () {
          const code = body.querySelector('#ptf-code').value.trim();
          const name = body.querySelector('#ptf-name').value.trim();
          if (!code || !name) {
            KhoUI.toast('Vui lòng nhập Mã và Tên đối tượng.', 'warning');
            return;
          }
          const payload = {
            id: isEdit ? existing.id : KhoUtils.uid('pt'),
            type: body.querySelector('#ptf-type').value,
            code: code,
            name: name,
            contactPerson: body.querySelector('#ptf-contact').value.trim(),
            phone: body.querySelector('#ptf-phone').value.trim(),
            departmentOrAddress: body.querySelector('#ptf-addr').value.trim(),
            note: body.querySelector('#ptf-note').value.trim(),
          };
          KhoUI.closeModal();
          ctx.mutateState(function (draft) {
            if (isEdit) {
              draft.partners = draft.partners.map(function (x) { return x.id === payload.id ? payload : x; });
              ctx.pushAudit(draft, 'CẬP NHẬT ĐỐI TƯỢNG', 'PARTNER', payload.code, `Cập nhật ${payload.name}`);
            } else {
              draft.partners.push(payload);
              ctx.pushAudit(draft, 'THÊM ĐỐI TƯỢNG', 'PARTNER', payload.code, `Thêm ${payload.name}`);
            }
          }, isEdit ? 'Đã cập nhật đối tượng.' : 'Đã thêm đối tượng.');
        };
      },
    });
  }

  global.KhoViewMaster = ViewsMaster;
})(typeof window !== 'undefined' ? window : globalThis);
