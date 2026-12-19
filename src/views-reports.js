/**
 * Phân hệ F: Báo cáo Tổng hợp Nhập - Xuất - Tồn (tiêu đề 2 tầng chuẩn, xuất Excel .xlsx giữ bố cục 2 tầng)
 * và Thẻ kho chi tiết theo dòng thời gian cho từng mã hàng.
 */
(function (global) {
  'use strict';

  const ViewsReports = {};

  ViewsReports.render = function (container, ctx) {
    const state = ctx.state;
    const e = KhoUtils.escapeHTML;
    const uiState = ctx.viewState.reports || (ctx.viewState.reports = {
      tab: 'nxt',
      fromDate: KhoUtils.firstDayOfMonthISO(),
      toDate: KhoUtils.todayISO(),
      warehouseId: 'ALL',
      search: '',
      includeTransfers: true,
      page: 1,
    });

    const tab = uiState.tab === 'audit' ? 'audit' : 'nxt';
    container.innerHTML = `
      <div class="subtabs" id="rep-subtabs">
        <button class="subtab-btn ${tab === 'nxt' ? 'active' : ''}" data-rtab="nxt">Tổng hợp Nhập - Xuất - Tồn</button>
        <button class="subtab-btn ${tab === 'audit' ? 'active' : ''}" data-rtab="audit">Lịch sử thao tác (${(state.auditLogs || []).length})</button>
      </div>
      <div id="rep-tab-body"></div>`;

    container.querySelectorAll('#rep-subtabs [data-rtab]').forEach(function (btn) {
      btn.onclick = function () {
        uiState.tab = btn.getAttribute('data-rtab');
        ctx.rerender();
      };
    });

    const bodyEl = container.querySelector('#rep-tab-body');
    if (tab === 'audit') {
      KhoViewDocs.renderAuditLogs(bodyEl, ctx);
      return;
    }

    const report = KhoEngine.computeNXTReport(state, uiState);
    const nxtPg = KhoUI.paginate(report.rows, uiState.page, 50);
    uiState.page = nxtPg.page;
    const warehousesById = {};
    (state.warehouses || []).forEach(function (w) { warehousesById[w.id] = w; });

    const whOptions = ['<option value="ALL">Tất cả các kho</option>']
      .concat((state.warehouses || []).map(function (w) {
        return `<option value="${e(w.id)}" ${uiState.warehouseId === w.id ? 'selected' : ''}>${e(w.name)}</option>`;
      }))
      .join('');

    const currentWhName = uiState.warehouseId === 'ALL'
      ? 'Tất cả các kho'
      : ((warehousesById[uiState.warehouseId] || {}).name || '—');

    bodyEl.innerHTML = `
      <div class="panel">
        <div class="panel-header">
          <h2 class="panel-title">
            ${KhoIcons.svg('barChart', 17)}
            <span>Báo cáo Tổng hợp N - X - T</span>
          </h2>
          <div class="toolbar-group">
            <button class="btn btn-success btn-sm" id="btn-export-nxt-xlsx">
              ${KhoIcons.svg('fileSpreadsheet', 14)} Xuất Excel (.xlsx)
            </button>
          </div>
        </div>
        <div class="panel-body">
          <div class="toolbar" style="background:#f8fafc;padding:10px 12px;border-radius:8px;border:1px solid var(--border)">
            <div class="toolbar-group">
              <div class="field" style="width:140px">
                <label class="field-label">Từ ngày</label>
                <input class="input input-sm" type="date" id="nxt-from" value="${e(uiState.fromDate)}" />
              </div>
              <div class="field" style="width:140px">
                <label class="field-label">Đến ngày</label>
                <input class="input input-sm" type="date" id="nxt-to" value="${e(uiState.toDate)}" />
              </div>
              <div class="field" style="width:185px">
                <label class="field-label">Kho</label>
                <select class="select select-sm" id="nxt-wh">${whOptions}</select>
              </div>
              <div class="field" style="width:225px">
                <label class="field-label">Tìm hàng hóa / Kệ-Hộp</label>
                <div class="search-wrap">
                  ${KhoIcons.svg('search', 14)}
                  <input class="input input-sm" id="nxt-search" placeholder="Mã, tên, kệ/hộp..." value="${e(uiState.search)}" />
                </div>
              </div>
            </div>

            <div class="toolbar-group" style="align-self:flex-end">
              <button class="btn btn-xs" id="nxt-preset-this">Tháng này</button>
              <button class="btn btn-xs" id="nxt-preset-prev">Tháng trước</button>
              <button class="btn btn-xs" id="nxt-preset-year">Từ đầu năm</button>
            </div>
          </div>

          <div class="table-wrap">
            <table class="erp-table nxt-table">
              <thead>
                <tr class="tier-1">
                  <th rowspan="2" style="width:42px">STT</th>
                  <th rowspan="2" style="min-width:110px">Mã hàng</th>
                  <th rowspan="2" style="min-width:180px">Tên kỹ thuật</th>
                  <th rowspan="2" style="min-width:150px">Tên truyền thống</th>
                  <th rowspan="2" style="width:64px">ĐVT</th>
                  <th colspan="2" class="col-open">Tồn đầu</th>
                  <th colspan="2" class="col-in">Nhập</th>
                  <th colspan="2" class="col-out">Xuất</th>
                  <th colspan="3" class="col-close">Tồn cuối</th>
                </tr>
                <tr class="tier-2">
                  <th class="col-open">SL</th>
                  <th class="col-open">Đơn giá</th>
                  <th class="col-in">SL</th>
                  <th class="col-in">Đơn giá</th>
                  <th class="col-out">SL</th>
                  <th class="col-out">ĐG</th>
                  <th class="col-close">SL</th>
                  <th class="col-close">ĐG</th>
                  <th class="col-close">Thành tiền tồn cuối</th>
                </tr>
              </thead>
              <tbody>
                ${report.rows.length === 0 ? `
                  <tr><td colspan="14" class="tc muted" style="padding:26px">Không có mặt hàng nào khớp bộ lọc báo cáo.</td></tr>
                ` : nxtPg.items.map(function (r, idx) {
                  const p = r.product;
                  return `
                    <tr class="clickable-row" data-nxt-pid="${e(p.id)}" title="Vị trí: ${e(KhoUtils.formatLocation(p))} — Bấm để xem Thẻ kho">
                      <td class="tc muted">${nxtPg.startIdx + idx + 1}</td>
                      <td class="mono fw-700" style="color:var(--primary)">${e(p.sku)}</td>
                      <td class="fw-600">${e(p.name)}</td>
                      <td>${p.altName ? e(p.altName) : '<span class="muted">—</span>'}</td>
                      <td class="tc">${e(p.unit)}</td>
                      <td class="tr">${KhoUtils.formatQty(r.openQty)}</td>
                      <td class="tr muted">${r.openQty > 0 ? KhoUtils.formatMoney(r.openPrice) : '0'}</td>
                      <td class="tr" style="color:#059669;font-weight:${r.inQty > 0 ? '700' : '400'}">${KhoUtils.formatQty(r.inQty)}</td>
                      <td class="tr muted">${r.inQty > 0 ? KhoUtils.formatMoney(r.inPrice) : '0'}</td>
                      <td class="tr" style="color:#dc2626;font-weight:${r.outQty > 0 ? '700' : '400'}">${KhoUtils.formatQty(r.outQty)}</td>
                      <td class="tr muted">${r.outQty > 0 ? KhoUtils.formatMoney(r.outPrice) : '0'}</td>
                      <td class="tr fw-700">${KhoUtils.formatQty(r.closeQty)}</td>
                      <td class="tr">${r.closeQty > 0 ? KhoUtils.formatMoney(r.closePrice) : '0'}</td>
                      <td class="tr fw-700" style="color:#0f172a;background:#f8fafc">${KhoUtils.formatMoney(r.closeValue)}</td>
                    </tr>`;
                }).join('')}
              </tbody>
              <tfoot>
                <tr class="total-row">
                  <td colspan="5" class="tc">TỔNG CỘNG (${report.rows.length} mã hàng)</td>
                  <td class="tr">${KhoUtils.formatQty(report.totals.openQty)}</td>
                  <td class="tc muted">—</td>
                  <td class="tr" style="color:#059669">${KhoUtils.formatQty(report.totals.inQty)}</td>
                  <td class="tc muted">—</td>
                  <td class="tr" style="color:#dc2626">${KhoUtils.formatQty(report.totals.outQty)}</td>
                  <td class="tc muted">—</td>
                  <td class="tr">${KhoUtils.formatQty(report.totals.closeQty)}</td>
                  <td class="tc muted">—</td>
                  <td class="tr" style="color:#1e3a5f;font-size:13.5px">${KhoUtils.formatMoney(report.totals.closeValue)} đ</td>
                </tr>
              </tfoot>
            </table>
          </div>
          ${KhoUI.renderPagerHTML('nxt-pager', nxtPg)}
        </div>
      </div>`;

    KhoUI.bindPager(bodyEl, 'nxt-pager', function (p) {
      uiState.page = p;
      ctx.rerender();
    });

    container.querySelector('#nxt-from').onchange = function (ev) {
      uiState.fromDate = ev.target.value;
      uiState.page = 1;
      ctx.rerender();
    };
    container.querySelector('#nxt-to').onchange = function (ev) {
      uiState.toDate = ev.target.value;
      uiState.page = 1;
      ctx.rerender();
    };
    container.querySelector('#nxt-wh').onchange = function (ev) {
      uiState.warehouseId = ev.target.value;
      uiState.page = 1;
      ctx.rerender();
    };
    const searchInp = container.querySelector('#nxt-search');
    if (searchInp) {
      searchInp.oninput = function () {
        uiState.search = searchInp.value;
        uiState.page = 1;
        ctx.rerenderKeepFocus('nxt-search', searchInp.selectionStart);
      };
    }

    container.querySelector('#nxt-preset-this').onclick = function () {
      uiState.fromDate = KhoUtils.firstDayOfMonthISO();
      uiState.toDate = KhoUtils.todayISO();
      uiState.page = 1;
      ctx.rerender();
    };
    container.querySelector('#nxt-preset-prev').onclick = function () {
      const now = new Date(KhoUtils.todayISO() + 'T00:00:00');
      const firstPrev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const lastPrev = new Date(now.getFullYear(), now.getMonth(), 0);
      const fmt = function (d) {
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      };
      uiState.fromDate = fmt(firstPrev);
      uiState.toDate = fmt(lastPrev);
      uiState.page = 1;
      ctx.rerender();
    };
    container.querySelector('#nxt-preset-year').onclick = function () {
      uiState.fromDate = KhoUtils.todayISO().slice(0, 4) + '-01-01';
      uiState.toDate = KhoUtils.todayISO();
      uiState.page = 1;
      ctx.rerender();
    };

    container.querySelector('#btn-export-nxt-xlsx').onclick = function () {
      KhoXlsx.exportNXTToXlsx(report, {
        companyName: state.settings && state.settings.companyName,
        warehouseName: currentWhName,
      });
      KhoUI.toast('Đã xuất file Excel N-X-T với đầy đủ tiêu đề 2 tầng!', 'success');
    };

    container.querySelectorAll('[data-nxt-pid]').forEach(function (tr) {
      tr.onclick = function () {
        ViewsReports.openStockCardModal(ctx, tr.getAttribute('data-nxt-pid'), {
          warehouseId: uiState.warehouseId,
          fromDate: uiState.fromDate,
          toDate: uiState.toDate,
        });
      };
    });
  };

  /**
   * Modal Thẻ kho chi tiết theo dòng thời gian
   */
  ViewsReports.openStockCardModal = function (ctx, productId, initialOpts) {
    const state = ctx.state;
    const e = KhoUtils.escapeHTML;
    const opts = Object.assign({
      warehouseId: 'ALL',
      fromDate: KhoUtils.firstDayOfMonthISO(),
      toDate: KhoUtils.todayISO(),
    }, initialOpts || {});

    function renderCardBody() {
      const card = KhoEngine.computeStockCard(state, productId, opts);
      const p = card.product || {};
      const whOpts = ['<option value="ALL">Tất cả các kho</option>']
        .concat((state.warehouses || []).map(function (w) {
          return `<option value="${e(w.id)}" ${opts.warehouseId === w.id ? 'selected' : ''}>${e(w.name)}</option>`;
        }))
        .join('');

      return `
        <div class="alert-banner alert-info" style="justify-content:space-between;flex-wrap:wrap">
          <div>
            <div style="font-size:14.5px;font-weight:700">${e(p.sku || '')} — ${e(p.name || '')}</div>
            ${p.altName ? `<div style="font-size:12.5px;color:#334155">Tên truyền thống: <strong>${e(p.altName)}</strong></div>` : ''}
            <div style="font-size:12px">ĐVT: <strong>${e(p.unit || '')}</strong> · Vị trí: <strong>${e(KhoUtils.formatLocation(p))}</strong> ${p.locationNote ? `(${e(p.locationNote)})` : ''}</div>
          </div>
          <div class="toolbar-group">
            <select class="select select-sm" id="sc-wh" style="width:165px">${whOpts}</select>
            <input class="input input-sm" type="date" id="sc-from" value="${e(opts.fromDate)}" style="width:132px" />
            <input class="input input-sm" type="date" id="sc-to" value="${e(opts.toDate)}" style="width:132px" />
          </div>
        </div>

        <div class="stats-grid" style="margin-bottom:12px">
          <div class="stat-card" style="padding:10px 12px">
            <div class="stat-top"><span>Tồn đầu kỳ</span></div>
            <div class="stat-value" style="font-size:18px">${KhoUtils.formatQty(card.openingQty)} ${e(p.unit || '')}</div>
            <div class="stat-foot">${KhoUtils.formatMoney(card.openingValue)} đ (ĐG: ${KhoUtils.formatMoney(card.openingAvgCost)})</div>
          </div>
          <div class="stat-card" style="padding:10px 12px">
            <div class="stat-top"><span>Tổng Nhập trong kỳ</span></div>
            <div class="stat-value" style="font-size:18px;color:#059669">+${KhoUtils.formatQty(card.totalInQty)}</div>
            <div class="stat-foot">${KhoUtils.formatMoney(card.totalInValue)} đ</div>
          </div>
          <div class="stat-card" style="padding:10px 12px">
            <div class="stat-top"><span>Tổng Xuất trong kỳ</span></div>
            <div class="stat-value" style="font-size:18px;color:#dc2626">-${KhoUtils.formatQty(card.totalOutQty)}</div>
            <div class="stat-foot">${KhoUtils.formatMoney(card.totalOutValue)} đ</div>
          </div>
          <div class="stat-card" style="padding:10px 12px;border-color:#93c5fd;background:#eff6ff">
            <div class="stat-top"><span>Tồn cuối kỳ</span></div>
            <div class="stat-value" style="font-size:18px;color:#1e3a5f">${KhoUtils.formatQty(card.closingQty)} ${e(p.unit || '')}</div>
            <div class="stat-foot">${KhoUtils.formatMoney(card.closingValue)} đ (BQGQ: ${KhoUtils.formatMoney(card.closingAvgCost)})</div>
          </div>
        </div>

        <div class="table-wrap" style="max-height:380px">
          <table class="erp-table">
            <thead>
              <tr>
                <th>Ngày CT</th>
                <th>Số phiếu</th>
                <th>Loại GD</th>
                <th>Kho</th>
                <th>Đối tượng / Diễn giải</th>
                <th class="tr">SL Nhập</th>
                <th class="tr">ĐG Nhập</th>
                <th class="tr">SL Xuất</th>
                <th class="tr">ĐG Xuất</th>
                <th class="tr">Tồn lũy kế</th>
                <th class="tr">Giá trị tồn</th>
              </tr>
            </thead>
            <tbody>
              <tr style="background:#f8fafc;font-weight:600">
                <td>${KhoUtils.formatDateVN(opts.fromDate)}</td>
                <td colspan="4">Số dư Tồn đầu kỳ</td>
                <td class="tr">—</td><td class="tr">—</td><td class="tr">—</td><td class="tr">—</td>
                <td class="tr fw-700">${KhoUtils.formatQty(card.openingQty)}</td>
                <td class="tr">${KhoUtils.formatMoney(card.openingValue)}</td>
              </tr>
              ${card.movements.length === 0 ? `
                <tr><td colspan="11" class="tc muted" style="padding:20px">Không phát sinh giao dịch nhập/xuất trong khoảng thời gian này.</td></tr>
              ` : card.movements.map(function (mv) {
                return `
                  <tr>
                    <td>${KhoUtils.formatDateVN(mv.docDate)}</td>
                    <td><button class="sku-link mono" data-sc-doc="${e(mv.docId)}" data-sc-type="${e(mv.docType)}">${e(mv.docNo)}</button></td>
                    <td>${e(mv.typeLabel)}</td>
                    <td>${e(mv.warehouseName)}</td>
                    <td>
                      <div>${e(mv.partnerOrDesc)}</div>
                      ${mv.note ? `<div class="muted" style="font-size:11px">${e(mv.note)}</div>` : ''}
                    </td>
                    <td class="tr" style="color:#059669;font-weight:600">${mv.inQty > 0 ? KhoUtils.formatQty(mv.inQty) : '—'}</td>
                    <td class="tr muted">${mv.inQty > 0 ? KhoUtils.formatMoney(mv.inPrice) : '—'}</td>
                    <td class="tr" style="color:#dc2626;font-weight:600">${mv.outQty > 0 ? KhoUtils.formatQty(mv.outQty) : '—'}</td>
                    <td class="tr muted">${mv.outQty > 0 ? KhoUtils.formatMoney(mv.outPrice) : '—'}</td>
                    <td class="tr fw-700">${KhoUtils.formatQty(mv.runningQty)}</td>
                    <td class="tr">${KhoUtils.formatMoney(mv.runningValue)}</td>
                  </tr>`;
              }).join('')}
            </tbody>
          </table>
        </div>`;
    }

    KhoUI.openModal({
      titleHTML: `${KhoIcons.svg('package', 17)}<span>Thẻ Kho Chi Tiết</span>`,
      size: 'xl',
      bodyHTML: renderCardBody(),
      footerHTML: `
        <div class="muted" style="font-size:12px">Bấm vào Số phiếu để mở xem chi tiết chứng từ gốc</div>
        <button class="btn" id="sc-close">Đóng</button>`,
      onMount: function (body, footer) {
        function bindInner() {
          const whSel = body.querySelector('#sc-wh');
          const fromInp = body.querySelector('#sc-from');
          const toInp = body.querySelector('#sc-to');
          if (whSel) whSel.onchange = function () { opts.warehouseId = whSel.value; body.innerHTML = renderCardBody(); bindInner(); };
          if (fromInp) fromInp.onchange = function () { opts.fromDate = fromInp.value; body.innerHTML = renderCardBody(); bindInner(); };
          if (toInp) toInp.onchange = function () { opts.toDate = toInp.value; body.innerHTML = renderCardBody(); bindInner(); };
          body.querySelectorAll('[data-sc-doc]').forEach(function (btn) {
            btn.onclick = function () {
              const docId = btn.getAttribute('data-sc-doc');
              const docType = btn.getAttribute('data-sc-type');
              KhoUI.closeModal();
              ctx.navigateAndOpenDoc(docType, docId);
            };
          });
        }
        bindInner();
        footer.querySelector('#sc-close').onclick = KhoUI.closeModal;
      },
    });
  };

  global.KhoViewReports = ViewsReports;
})(typeof window !== 'undefined' ? window : globalThis);
