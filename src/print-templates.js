/**
 * Mẫu in Phiếu Nhập / Phiếu Xuất / Chuyển Kho / Kiểm Kê khổ A4 & A5 chuẩn ERP Việt Nam
 * kèm khu vực chữ ký (Người lập phiếu, Thủ kho, Người giao/nhận, Phụ trách).
 */
(function (global) {
  'use strict';

  const PrintTemplates = {};

  function statusLabelVN(status) {
    if (status === 'APPROVED') return 'Đã duyệt';
    if (status === 'CANCELLED') return 'Đã hủy';
    return 'Nháp (Chưa duyệt)';
  }

  PrintTemplates.renderDocumentHTML = function (doc, state, paperSize) {
    const e = KhoUtils.escapeHTML;
    const settings = (state && state.settings) || {};
    const productsById = {};
    (state.products || []).forEach(function (p) { productsById[p.id] = p; });
    const warehousesById = {};
    (state.warehouses || []).forEach(function (w) { warehousesById[w.id] = w; });
    const partnersById = {};
    (state.partners || []).forEach(function (pt) { partnersById[pt.id] = pt; });

    const sizeClass = paperSize === 'A5' ? 'print-sheet print-a5' : 'print-sheet print-a4';

    let title = 'CHỨNG TỪ KHO';
    let subMetaHTML = '';
    let tableHTML = '';
    let totalAmount = 0;
    let signRoles = [];

    const docDateParts = String(doc.docDate || KhoUtils.todayISO()).split('-');
    const dateLine = docDateParts.length === 3
      ? `Ngày ${docDateParts[2]} tháng ${docDateParts[1]} năm ${docDateParts[0]}`
      : KhoUtils.formatDateVN(doc.docDate);

    if (doc.type === 'PN') {
      title = 'PHIẾU NHẬP KHO';
      const sup = partnersById[doc.supplierId] || {};
      const wh = warehousesById[doc.warehouseId] || {};
      subMetaHTML = `
        <div class="print-meta-grid">
          <div><strong>Nhà cung cấp:</strong> ${e(sup.name || doc.supplierName || '—')}</div>
          <div><strong>Kho nhập:</strong> ${e(wh.name || doc.warehouseName || '—')}</div>
          <div><strong>Địa chỉ / Liên hệ:</strong> ${e(sup.departmentOrAddress || '—')} ${sup.phone ? '(' + e(sup.phone) + ')' : ''}</div>
          <div><strong>Trạng thái:</strong> ${e(statusLabelVN(doc.status))}</div>
          <div style="grid-column: 1 / -1"><strong>Diễn giải / Ghi chú:</strong> ${e(doc.note || '—')}</div>
        </div>`;

      const rows = (doc.lines || []).map(function (ln, idx) {
        const p = productsById[ln.productId] || {};
        const lWh = warehousesById[ln.warehouseId || doc.warehouseId] || {};
        const tt = Math.round((Number(ln.qty) || 0) * (Number(ln.unitPrice) || 0));
        totalAmount += tt;
        const loc = ln.locationText || KhoUtils.formatLocation(p);
        return `
          <tr>
            <td class="tc">${idx + 1}</td>
            <td><strong>${e(p.sku || ln.sku || '')}</strong></td>
            <td>${e(p.name || ln.name || '')}${(p.altName || ln.altName) ? `<div style="font-size:10.5px;color:#444">(${e(p.altName || ln.altName)})</div>` : ''}</td>
            <td class="tc">${e(p.unit || ln.unit || '')}</td>
            <td class="tr">${KhoUtils.formatQty(ln.qty)}</td>
            <td class="tr">${KhoUtils.formatMoney(ln.unitPrice)}</td>
            <td class="tr"><strong>${KhoUtils.formatMoney(tt)}</strong></td>
            <td>${e(ln.note || '')}</td>
            <td>${e(lWh.name || ln.warehouseName || doc.warehouseName || '')}</td>
            <td>${e(loc)}</td>
          </tr>`;
      }).join('');

      tableHTML = `
        <table class="print-table">
          <thead>
            <tr>
              <th style="width:32px">STT</th>
              <th>Mã hàng</th>
              <th>Tên hàng</th>
              <th>ĐVT</th>
              <th class="tr">SL</th>
              <th class="tr">Giá nhập (ĐG)</th>
              <th class="tr">TT (Thành tiền)</th>
              <th>Ghi chú</th>
              <th>Kho</th>
              <th>Vị trí để (Kệ/Hộp)</th>
            </tr>
          </thead>
          <tbody>
            ${rows}
            <tr class="print-total-row">
              <td colspan="6" class="tr"><strong>Cộng thành tiền:</strong></td>
              <td class="tr"><strong>${KhoUtils.formatMoney(totalAmount)}</strong></td>
              <td colspan="3"></td>
            </tr>
          </tbody>
        </table>`;
      signRoles = ['Người lập phiếu', 'Người giao hàng', 'Thủ kho', 'Kế toán / Phụ trách'];
    } else if (doc.type === 'PX') {
      title = 'PHIẾU XUẤT KHO';
      const rec = partnersById[doc.receiverId] || {};
      const wh = warehousesById[doc.warehouseId] || {};
      subMetaHTML = `
        <div class="print-meta-grid">
          <div><strong>Bộ phận / Người nhận:</strong> ${e(rec.name || doc.receiverName || '—')}</div>
          <div><strong>Kho xuất:</strong> ${e(wh.name || '—')}</div>
          <div><strong>Lý do xuất:</strong> ${e(doc.reason || '—')}</div>
          <div><strong>Trạng thái:</strong> ${e(statusLabelVN(doc.status))}</div>
          <div style="grid-column: 1 / -1"><strong>Ghi chú:</strong> ${e(doc.note || '—')}</div>
        </div>`;

      const rows = (doc.lines || []).map(function (ln, idx) {
        const p = productsById[ln.productId] || {};
        const tt = Math.round((Number(ln.qty) || 0) * (Number(ln.unitPrice) || 0));
        totalAmount += tt;
        return `
          <tr>
            <td class="tc">${idx + 1}</td>
            <td><strong>${e(p.sku || '')}</strong></td>
            <td>${e(p.name || '')}${p.altName ? `<div style="font-size:10.5px;color:#444">(${e(p.altName)})</div>` : ''}</td>
            <td class="tc">${e(p.unit || '')}</td>
            <td class="tr">${KhoUtils.formatQty(ln.qty)}</td>
            <td class="tr">${KhoUtils.formatMoney(ln.unitPrice)}</td>
            <td class="tr"><strong>${KhoUtils.formatMoney(tt)}</strong></td>
          </tr>`;
      }).join('');

      tableHTML = `
        <table class="print-table">
          <thead>
            <tr>
              <th style="width:36px">STT</th>
              <th>Mã hàng</th>
              <th>Tên hàng</th>
              <th>ĐVT</th>
              <th class="tr">SL</th>
              <th class="tr">Giá xuất (ĐG)</th>
              <th class="tr">TT (Thành tiền)</th>
            </tr>
          </thead>
          <tbody>
            ${rows}
            <tr class="print-total-row">
              <td colspan="6" class="tr"><strong>Cộng thành tiền:</strong></td>
              <td class="tr"><strong>${KhoUtils.formatMoney(totalAmount)}</strong></td>
            </tr>
          </tbody>
        </table>`;
      signRoles = ['Người lập phiếu', 'Người nhận hàng', 'Thủ kho', 'Kế toán / Phụ trách'];
    } else if (doc.type === 'CK') {
      title = 'PHIẾU CHUYỂN KHO NỘI BỘ';
      const fromWh = warehousesById[doc.fromWarehouseId] || {};
      const toWh = warehousesById[doc.toWarehouseId] || {};
      subMetaHTML = `
        <div class="print-meta-grid">
          <div><strong>Kho xuất chuyển đi:</strong> ${e(fromWh.name || '—')}</div>
          <div><strong>Kho nhận chuyển đến:</strong> ${e(toWh.name || '—')}</div>
          <div><strong>Trạng thái:</strong> ${e(statusLabelVN(doc.status))}</div>
          <div><strong>Ghi chú:</strong> ${e(doc.note || '—')}</div>
        </div>`;

      const rows = (doc.lines || []).map(function (ln, idx) {
        const p = productsById[ln.productId] || {};
        const tt = Math.round((Number(ln.qty) || 0) * (Number(ln.unitPrice) || 0));
        totalAmount += tt;
        return `
          <tr>
            <td class="tc">${idx + 1}</td>
            <td><strong>${e(p.sku || '')}</strong></td>
            <td>${e(p.name || '')}${p.altName ? `<div style="font-size:10.5px;color:#444">(${e(p.altName)})</div>` : ''}</td>
            <td class="tc">${e(p.unit || '')}</td>
            <td class="tr">${KhoUtils.formatQty(ln.qty)}</td>
            <td class="tr">${KhoUtils.formatMoney(ln.unitPrice)}</td>
            <td class="tr"><strong>${KhoUtils.formatMoney(tt)}</strong></td>
            <td>${e(ln.note || '')}</td>
          </tr>`;
      }).join('');

      tableHTML = `
        <table class="print-table">
          <thead>
            <tr>
              <th style="width:36px">STT</th>
              <th>Mã hàng</th>
              <th>Tên hàng</th>
              <th>ĐVT</th>
              <th class="tr">SL chuyển</th>
              <th class="tr">Đơn giá BQGQ</th>
              <th class="tr">Thành tiền</th>
              <th>Ghi chú</th>
            </tr>
          </thead>
          <tbody>
            ${rows}
            <tr class="print-total-row">
              <td colspan="6" class="tr"><strong>Cộng giá trị luân chuyển:</strong></td>
              <td class="tr"><strong>${KhoUtils.formatMoney(totalAmount)}</strong></td>
              <td></td>
            </tr>
          </tbody>
        </table>`;
      signRoles = ['Người lập phiếu', 'Thủ kho xuất', 'Thủ kho nhận', 'Phụ trách kho'];
    } else if (doc.type === 'KK') {
      title = 'BIÊN BẢN KIỂM KÊ & ĐIỀU CHỈNH KHO';
      const wh = warehousesById[doc.warehouseId] || {};
      subMetaHTML = `
        <div class="print-meta-grid">
          <div><strong>Kho kiểm kê:</strong> ${e(wh.name || '—')}</div>
          <div><strong>Số phiếu điều chỉnh:</strong> ${e(doc.adjustmentDocNo || 'Chưa sinh')}</div>
          <div><strong>Người kiểm kê:</strong> ${e(doc.auditor || doc.createdBy || '—')}</div>
          <div><strong>Trạng thái:</strong> ${e(statusLabelVN(doc.status))}</div>
          <div style="grid-column: 1 / -1"><strong>Ghi chú:</strong> ${e(doc.note || '—')}</div>
        </div>`;

      const rows = (doc.lines || []).map(function (ln, idx) {
        const p = productsById[ln.productId] || {};
        const diff = Number(ln.diffQty) || 0;
        const dv = Math.round(diff * (Number(ln.unitPrice) || 0));
        totalAmount += dv;
        return `
          <tr>
            <td class="tc">${idx + 1}</td>
            <td><strong>${e(p.sku || '')}</strong></td>
            <td>${e(p.name || '')}${p.altName ? `<div style="font-size:10.5px;color:#444">(${e(p.altName)})</div>` : ''}</td>
            <td class="tc">${e(p.unit || '')}</td>
            <td class="tr">${KhoUtils.formatQty(ln.systemQty)}</td>
            <td class="tr">${KhoUtils.formatQty(ln.actualQty)}</td>
            <td class="tr"><strong>${diff > 0 ? '+' : ''}${KhoUtils.formatQty(diff)}</strong></td>
            <td class="tr">${KhoUtils.formatMoney(ln.unitPrice)}</td>
            <td class="tr">${dv > 0 ? '+' : ''}${KhoUtils.formatMoney(dv)}</td>
          </tr>`;
      }).join('');

      tableHTML = `
        <table class="print-table">
          <thead>
            <tr>
              <th style="width:32px">STT</th>
              <th>Mã hàng</th>
              <th>Tên hàng</th>
              <th>ĐVT</th>
              <th class="tr">Tồn sổ sách</th>
              <th class="tr">SL thực đếm</th>
              <th class="tr">Chênh lệch</th>
              <th class="tr">Đơn giá</th>
              <th class="tr">Giá trị lệch</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>`;
      signRoles = ['Người lập phiếu', 'Tổ kiểm kê', 'Thủ kho', 'Giám đốc'];
    }

    const amountWordsHTML = doc.type !== 'KK'
      ? `<div class="print-amount-words">Tổng số tiền (viết bằng chữ): <strong>${e(KhoUtils.numberToVietnameseWords(totalAmount))}</strong></div>`
      : '';

    const signHTML = signRoles.map(function (role) {
      return `
        <div class="print-sign-box">
          <div class="print-sign-title">${e(role)}</div>
          <div class="print-sign-sub">(Ký, họ tên)</div>
        </div>`;
    }).join('');

    return `
      <div class="${sizeClass}">
        <div class="print-company-bar">
          <div>
            <div class="print-company-name">${e(settings.companyName || 'CHỨNG TỪ KHO')}</div>
            ${settings.companyAddress ? `<div class="print-company-sub">${e(settings.companyAddress)}</div>` : ''}
            ${(settings.companyPhone || settings.companyTaxCode) ? `<div class="print-company-sub">${settings.companyPhone ? 'ĐT: ' + e(settings.companyPhone) : ''} ${settings.companyTaxCode ? '— MST: ' + e(settings.companyTaxCode) : ''}</div>` : ''}
          </div>
          <div class="print-doc-badge">
            <div><strong>Số phiếu:</strong> ${e(doc.docNo)}</div>
            <div>${e(dateLine)}</div>
          </div>
        </div>

        <h1 class="print-doc-title">${e(title)}</h1>
        ${doc.status === 'CANCELLED' ? '<div class="print-cancelled-stamp">CHỨNG TỪ ĐÃ HỦY</div>' : ''}
        ${subMetaHTML}
        ${tableHTML}
        ${amountWordsHTML}

        <div class="print-sign-date">${e(dateLine)}</div>
        <div class="print-sign-grid" style="grid-template-columns: repeat(${signRoles.length}, 1fr)">
          ${signHTML}
        </div>
      </div>`;
  };

  global.KhoPrint = PrintTemplates;
})(typeof window !== 'undefined' ? window : globalThis);
