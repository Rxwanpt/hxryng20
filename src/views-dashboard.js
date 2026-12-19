/**
 * Tổng quan & Cảnh báo tồn kho tối thiểu (mặc định = 3)
 */
(function (global) {
  'use strict';

  const ViewsDashboard = {};

  ViewsDashboard.render = function (container, ctx) {
    const state = ctx.state;
    const ledger = ctx.ledger;
    const e = KhoUtils.escapeHTML;
    const uiState = ctx.viewState.dashboard || (ctx.viewState.dashboard = {
      alertFilter: 'ALL',
      warehouseId: 'ALL',
      search: '',
      page: 1,
    });

    const warehousesById = {};
    (state.warehouses || []).forEach(function (w) { warehousesById[w.id] = w; });

    const totalSkus = (state.products || []).length;
    let totalStockValue = 0;
    let totalStockQty = 0;
    Object.keys(ledger.byProduct).forEach(function (pid) {
      totalStockValue += ledger.byProduct[pid].value || 0;
      totalStockQty += ledger.byProduct[pid].qty || 0;
    });

    const curMonthPrefix = KhoUtils.todayISO().slice(0, 7);
    let monthPN = 0;
    let monthPX = 0;
    (state.documents || []).forEach(function (d) {
      if (d.status !== 'APPROVED') return;
      if (String(d.docDate || '').startsWith(curMonthPrefix)) {
        if (d.type === 'PN') monthPN++;
        if (d.type === 'PX') monthPX++;
      }
    });

    const rows = (state.products || []).map(function (p) {
      const stockInfo = KhoEngine.getStockInfo(ledger, uiState.warehouseId, p.id);
      const alertInfo = KhoEngine.evaluateAlertStatus(p, stockInfo.qty, state.settings);
      const wh = warehousesById[p.defaultWarehouseId];
      return {
        product: p,
        qty: stockInfo.qty,
        alert: alertInfo,
        warehouseName: uiState.warehouseId === 'ALL'
          ? (wh ? wh.name : '—')
          : ((warehousesById[uiState.warehouseId] || {}).name || '—'),
      };
    });

    const countCritical = rows.filter(function (r) { return r.alert.code === 'CRITICAL'; }).length;
    const countLow = rows.filter(function (r) { return r.alert.code === 'LOW'; }).length;
    const countNeedBuy = rows.filter(function (r) { return r.alert.needsPurchase; }).length;
    const countSafe = rows.filter(function (r) { return r.alert.code === 'SAFE'; }).length;

    const searchNorm = KhoUtils.normalizeText(uiState.search || '');
    const filteredRows = rows
      .filter(function (r) {
        if (uiState.alertFilter === 'NEED_BUY' && !r.alert.needsPurchase) return false;
        if (uiState.alertFilter === 'CRITICAL' && r.alert.code !== 'CRITICAL') return false;
        if (uiState.alertFilter === 'LOW' && r.alert.code !== 'LOW') return false;
        if (uiState.alertFilter === 'SAFE' && r.alert.code !== 'SAFE') return false;
        if (searchNorm) {
          const hay = KhoUtils.normalizeText(`${r.product.sku} ${r.product.name} ${r.product.altName || ''} ${r.product.locationShelf || ''} ${r.product.locationBox || ''}`);
          if (!hay.includes(searchNorm)) return false;
        }
        return true;
      })
      .sort(function (a, b) {
        if (a.alert.priority !== b.alert.priority) return a.alert.priority - b.alert.priority;
        return a.qty - b.qty;
      });

    const whOptions = ['<option value="ALL">Tất cả kho</option>']
      .concat((state.warehouses || []).map(function (w) {
        return `<option value="${e(w.id)}" ${uiState.warehouseId === w.id ? 'selected' : ''}>${e(w.name)}</option>`;
      }))
      .join('');

    const dashPg = KhoUI.paginate(filteredRows, uiState.page, 25);
    uiState.page = dashPg.page;

    const recentDocs = (state.documents || [])
      .slice()
      .sort(function (a, b) {
        return (String(b.docDate || '') + String(b.createdAt || '')).localeCompare(String(a.docDate || '') + String(a.createdAt || ''));
      })
      .slice(0, 5);

    container.innerHTML = `
      <div class="stats-grid">
        <div class="stat-card">
          <div class="stat-top">
            <span>Tổng mã hàng</span>
            <span class="stat-icon" style="background:#eff6ff;color:#2563eb">${KhoIcons.svg('package', 16)}</span>
          </div>
          <div class="stat-value">${KhoUtils.formatMoney(totalSkus)}</div>
          <div class="stat-foot">Tổng tồn: ${KhoUtils.formatQty(totalStockQty)} đơn vị</div>
        </div>

        <div class="stat-card">
          <div class="stat-top">
            <span>Giá trị tồn kho</span>
            <span class="stat-icon" style="background:#ecfdf5;color:#059669">${KhoIcons.svg('barChart', 16)}</span>
          </div>
          <div class="stat-value">${KhoUtils.formatMoney(totalStockValue)} đ</div>
          <div class="stat-foot">Theo giá bình quân</div>
        </div>

        <div class="stat-card">
          <div class="stat-top">
            <span>Phiếu tháng ${curMonthPrefix.slice(5, 7)}</span>
            <span class="stat-icon" style="background:#f0f9ff;color:#0369a1">${KhoIcons.svg('repeat', 16)}</span>
          </div>
          <div class="stat-value">${monthPN + monthPX} phiếu</div>
          <div class="stat-foot">
            <strong style="color:#059669">${monthPN} Nhập</strong> · <strong style="color:#dc2626">${monthPX} Xuất</strong>
          </div>
        </div>

        <div class="stat-card" style="${countCritical > 0 ? 'border-color:#fca5a5;background:#fffafa' : ''}">
          <div class="stat-top">
            <span>Cần nhập thêm</span>
            <span class="stat-icon" style="background:#fef2f2;color:#dc2626">${KhoIcons.svg('alert', 16)}</span>
          </div>
          <div class="stat-value" style="color:${countCritical > 0 ? '#dc2626' : '#059669'}">${countNeedBuy} mã</div>
          <div class="stat-foot">
            <span class="badge badge-danger" style="padding:1px 6px">${countCritical} Cần nhập</span>
            <span class="badge badge-warning" style="padding:1px 6px">${countLow} Sắp hết</span>
          </div>
        </div>
      </div>

      <div class="panel">
        <div class="panel-header">
          <h2 class="panel-title">
            ${KhoIcons.svg('alert', 17)}
            <span>Tồn kho &amp; Cảnh báo</span>
          </h2>
          <button class="btn btn-sm btn-primary" id="btn-quick-need-buy">${KhoIcons.svg('plus', 14)} Nhập bù tất cả mã thiếu</button>
        </div>
        <div class="panel-body">
          <div class="toolbar">
            <div class="filter-pills" id="dash-alert-pills">
              <button class="pill-btn ${uiState.alertFilter === 'ALL' ? 'active' : ''}" data-filter="ALL">Tất cả (${rows.length})</button>
              <button class="pill-btn ${uiState.alertFilter === 'NEED_BUY' ? 'active' : ''}" data-filter="NEED_BUY">Cần mua (${countNeedBuy})</button>
              <button class="pill-btn pill-danger ${uiState.alertFilter === 'CRITICAL' ? 'active' : ''}" data-filter="CRITICAL">Cần nhập (${countCritical})</button>
              <button class="pill-btn pill-warning ${uiState.alertFilter === 'LOW' ? 'active' : ''}" data-filter="LOW">Sắp hết (${countLow})</button>
              <button class="pill-btn pill-success ${uiState.alertFilter === 'SAFE' ? 'active' : ''}" data-filter="SAFE">An toàn (${countSafe})</button>
            </div>
            <div class="toolbar-group">
              <select class="select select-sm" id="dash-wh-select" style="width:165px">${whOptions}</select>
              <div class="search-wrap">
                ${KhoIcons.svg('search', 14)}
                <input class="input input-sm" id="dash-search" placeholder="Tìm mã, tên kỹ thuật, tên truyền thống..." value="${e(uiState.search)}" style="width:225px" />
              </div>
            </div>
          </div>

          <div class="table-wrap">
            <table class="erp-table">
              <thead>
                <tr>
                  <th>Mã hàng</th>
                  <th style="min-width:130px">Tên kỹ thuật</th>
                  <th style="min-width:120px">Tên truyền thống</th>
                  <th class="tc">ĐVT</th>
                  <th>Kho / Vị trí</th>
                  <th class="tr">Tồn</th>
                  <th class="tc">Trạng thái</th>
                  <th class="tc" style="width:135px">Thao tác</th>
                </tr>
              </thead>
              <tbody>
                ${filteredRows.length === 0 ? `
                  <tr><td colspan="8" class="tc muted" style="padding:20px">Không có mặt hàng nào.</td></tr>
                ` : dashPg.items.map(function (r) {
                  const p = r.product;
                  return `
                    <tr class="${r.alert.rowClass}">
                      <td><button class="sku-link" data-stockcard="${e(p.id)}">${e(p.sku)}</button></td>
                      <td class="fw-600">${e(p.name)}</td>
                      <td>${p.altName ? e(p.altName) : '<span class="muted">—</span>'}</td>
                      <td class="tc">${e(p.unit)}</td>
                      <td>${e(r.warehouseName)} · <span class="muted">${e(KhoUtils.formatLocation(p))}</span></td>
                      <td class="tr fw-700" style="color:${r.alert.code === 'CRITICAL' ? '#dc2626' : r.alert.code === 'LOW' ? '#b45309' : '#0f172a'}">${KhoUtils.formatQty(r.qty)}</td>
                      <td class="tc"><span class="badge ${r.alert.badgeClass}">${e(r.alert.label)}</span></td>
                      <td class="tc">
                        <div class="toolbar-group" style="justify-content:center;gap:4px">
                          <button class="btn btn-xs" data-stockcard="${e(p.id)}">Thẻ kho</button>
                          ${r.alert.needsPurchase ? `<button class="btn btn-xs btn-primary" data-reorder="${e(p.id)}">+ Nhập</button>` : ''}
                        </div>
                      </td>
                    </tr>`;
                }).join('')}
              </tbody>
            </table>
          </div>
          ${KhoUI.renderPagerHTML('dash-pager', dashPg)}
        </div>
      </div>

      <div class="panel">
        <div class="panel-header">
          <h2 class="panel-title">Phiếu gần đây</h2>
          <button class="btn btn-sm" id="btn-goto-nxt">Xem Báo cáo N - X - T</button>
        </div>
        <div class="panel-body">
          <div class="table-wrap">
            <table class="erp-table">
              <thead>
                <tr>
                  <th>Số phiếu</th>
                  <th>Loại</th>
                  <th>Ngày</th>
                  <th>Kho</th>
                  <th class="tc">Trạng thái</th>
                  <th class="tc">Mở</th>
                </tr>
              </thead>
              <tbody>
                ${recentDocs.map(function (d) {
                  const typeMap = { DK: 'Số dư đầu kỳ', PN: 'Phiếu Nhập', PX: 'Phiếu Xuất', CK: 'Chuyển Kho', KK: 'Kiểm Kê' };
                  let whText = (warehousesById[d.warehouseId] || {}).name || '—';
                  if (d.type === 'CK') {
                    whText = `${(warehousesById[d.fromWarehouseId] || {}).name || '?'} → ${(warehousesById[d.toWarehouseId] || {}).name || '?'}`;
                  }
                  const stBadge = d.status === 'APPROVED'
                    ? '<span class="badge badge-success">Đã duyệt</span>'
                    : d.status === 'CANCELLED'
                    ? '<span class="badge badge-danger">Đã hủy</span>'
                    : '<span class="badge badge-neutral">Nháp</span>';
                  return `
                    <tr>
                      <td class="fw-700 mono">${e(d.docNo)}</td>
                      <td>${e(typeMap[d.type] || d.type)}</td>
                      <td>${KhoUtils.formatDateVN(d.docDate)}</td>
                      <td>${e(whText)}</td>
                      <td class="tc">${stBadge}</td>
                      <td class="tc"><button class="btn btn-xs" data-opendoc="${e(d.id)}" data-doctype="${e(d.type)}">Xem</button></td>
                    </tr>`;
                }).join('')}
              </tbody>
            </table>
          </div>
        </div>
      </div>`;

    KhoUI.bindPager(container, 'dash-pager', function (p) {
      uiState.page = p;
      ctx.rerender();
    });

    container.querySelectorAll('#dash-alert-pills [data-filter]').forEach(function (btn) {
      btn.onclick = function () { uiState.alertFilter = btn.getAttribute('data-filter'); uiState.page = 1; ctx.rerender(); };
    });
    const whSel = container.querySelector('#dash-wh-select');
    if (whSel) whSel.onchange = function () { uiState.warehouseId = whSel.value; uiState.page = 1; ctx.rerender(); };
    const searchInp = container.querySelector('#dash-search');
    if (searchInp) {
      searchInp.oninput = function () {
        uiState.search = searchInp.value;
        uiState.page = 1;
        ctx.rerenderKeepFocus('dash-search', searchInp.selectionStart);
      };
    }
    container.querySelectorAll('[data-stockcard]').forEach(function (btn) {
      btn.onclick = function () { ctx.openStockCard(btn.getAttribute('data-stockcard'), uiState.warehouseId); };
    });
    container.querySelectorAll('[data-reorder]').forEach(function (btn) {
      btn.onclick = function () {
        const pid = btn.getAttribute('data-reorder');
        const row = rows.find(function (r) { return r.product.id === pid; });
        if (row) ctx.openQuickPNFromProducts([{ product: row.product, suggestedQty: Math.max(1, row.alert.suggestedOrderQty) }]);
      };
    });
    const quickNeedBtn = container.querySelector('#btn-quick-need-buy');
    if (quickNeedBtn) {
      quickNeedBtn.onclick = function () {
        const items = rows
          .filter(function (r) { return r.alert.needsPurchase; })
          .map(function (r) { return { product: r.product, suggestedQty: Math.max(1, r.alert.suggestedOrderQty) }; });
        if (items.length === 0) {
          KhoUI.toast('Tất cả mặt hàng đều đang đủ tồn.', 'success');
          return;
        }
        ctx.openQuickPNFromProducts(items);
      };
    }
    container.querySelectorAll('[data-opendoc]').forEach(function (btn) {
      btn.onclick = function () { ctx.navigateAndOpenDoc(btn.getAttribute('data-doctype'), btn.getAttribute('data-opendoc')); };
    });
    const gotoNxt = container.querySelector('#btn-goto-nxt');
    if (gotoNxt) gotoNxt.onclick = function () { ctx.navigate('reports'); };
  };

  global.KhoViewDashboard = ViewsDashboard;
})(typeof window !== 'undefined' ? window : globalThis);
