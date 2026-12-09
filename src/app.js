/**
 * Bộ điều phối chính của ứng dụng Quản lý Kho (tối giản, dễ dùng):
 * 6 mục chính + Cài đặt & Sao lưu JSON qua Modal gọn.
 */
(function (global) {
  'use strict';

  const ROUTE_META = {
    dashboard: { title: 'Tổng quan & Cảnh báo' },
    PN: { title: 'Phiếu Nhập kho' },
    PX: { title: 'Phiếu Xuất kho' },
    ops: { title: 'Chuyển kho & Kiểm kê' },
    reports: { title: 'Báo cáo N - X - T' },
    catalog: { title: 'Hàng hóa & Danh mục' },
  };

  const App = {
    state: null,
    ledger: null,
    route: 'dashboard',
    viewState: {},
    storageSource: '...',
  };

  function recomputeLedger() {
    App.ledger = KhoEngine.replayLedger(App.state);
  }

  function pushAudit(draft, action, entityType, entityCode, summary) {
    if (!Array.isArray(draft.auditLogs)) draft.auditLogs = [];
    draft.auditLogs.unshift({
      id: KhoUtils.uid('log'),
      timestamp: new Date().toISOString(),
      actor: (draft.settings && draft.settings.currentOperator) || 'Thủ kho',
      action: action,
      entityType: entityType,
      entityCode: entityCode,
      summary: summary,
    });
    if (draft.auditLogs.length > 500) {
      draft.auditLogs = draft.auditLogs.slice(0, 500);
    }
  }

  async function mutateState(mutatorFn, toastMessage, silent) {
    const next = JSON.parse(JSON.stringify(App.state));
    mutatorFn(next);
    App.state = KhoStorage.normalizeState(next);
    recomputeLedger();
    if (!silent) renderApp();
    if (toastMessage) KhoUI.toast(toastMessage, 'success');
    const saveRes = await KhoStorage.saveState(App.state);
    if (KhoStorage.isServerMode && KhoStorage.isServerMode() && saveRes && !saveRes.serverOk) {
      KhoUI.toast('Cảnh báo: Không kết nối được máy chủ SQLite, dữ liệu mới chỉ lưu tạm ở trình duyệt!', 'error', 6000);
      return;
    }
    if (saveRes && !saveRes.serverOk && !saveRes.idbOk && !saveRes.lsOk) {
      KhoUI.toast('Cảnh báo: Không thể lưu dữ liệu. Hãy tải file sao lưu .json!', 'error', 6000);
    }
  }

  function updateSidebarBadges() {
    let needBuyCount = 0;
    (App.state.products || []).forEach(function (p) {
      const st = KhoEngine.getStockInfo(App.ledger, 'ALL', p.id);
      if (KhoEngine.evaluateAlertStatus(p, st.qty, App.state.settings).needsPurchase) needBuyCount++;
    });
    const badge = document.getElementById('nav-alert-badge');
    if (badge) {
      badge.textContent = String(needBuyCount);
      badge.style.display = needBuyCount > 0 ? 'inline-block' : 'none';
    }
  }

  function buildContext() {
    return {
      state: App.state,
      ledger: App.ledger,
      viewState: App.viewState,
      rerender: renderCurrentView,
      rerenderKeepFocus: function (inputId, caretPos) {
        renderCurrentView();
        const el = document.getElementById(inputId);
        if (el) {
          el.focus();
          if (typeof caretPos === 'number' && typeof el.setSelectionRange === 'function') {
            el.setSelectionRange(caretPos, caretPos);
          }
        }
      },
      mutateState: mutateState,
      pushAudit: pushAudit,
      navigate: function (route) {
        App.route = route;
        closeMobileSidebar();
        renderApp();
      },
      navigateAndOpenDoc: function (docType, docId) {
        if (docType === 'DK') {
          const dkDoc = (App.state.documents || []).find(function (d) { return d.id === docId; });
          const prevOpening = (App.viewState.master && App.viewState.master.opening) || {};
          App.route = 'catalog';
          App.viewState.master = Object.assign({}, App.viewState.master, {
            tab: 'opening',
            opening: dkDoc ? Object.assign({}, prevOpening, { warehouseId: dkDoc.warehouseId }) : prevOpening,
          });
          closeMobileSidebar();
          renderApp();
          return;
        }
        if (docType === 'CK' || docType === 'KK') {
          App.route = 'ops';
          App.viewState.ops = Object.assign({}, App.viewState.ops, { tab: docType });
        } else {
          App.route = docType;
        }
        closeMobileSidebar();
        renderApp();
        const doc = (App.state.documents || []).find(function (d) { return d.id === docId; });
        if (doc) KhoViewDocs.openDocumentModal(buildContext(), docType, doc);
      },
      openStockCard: function (productId, warehouseId) {
        KhoViewReports.openStockCardModal(buildContext(), productId, {
          warehouseId: warehouseId || 'ALL',
          fromDate: KhoUtils.firstDayOfMonthISO(),
          toDate: KhoUtils.todayISO(),
        });
      },
      openQuickPNFromProducts: function (items) {
        const defaultWh = (App.state.warehouses[0] && App.state.warehouses[0].id) || '';
        const presetLines = items.map(function (entry) {
          const p = entry.product;
          const qty = Number(entry.suggestedQty) || 1;
          const unitPrice = Number(p.refImportPrice) || 0;
          return {
            id: KhoUtils.uid('ln'),
            productId: p.id,
            qty: qty,
            unitPrice: unitPrice,
            total: Math.round(qty * unitPrice),
            note: '',
            warehouseId: p.defaultWarehouseId || defaultWh,
            locationText: KhoUtils.formatLocation(p),
          };
        });
        App.route = 'PN';
        renderApp();
        KhoViewDocs.openDocumentModal(buildContext(), 'PN', null, presetLines);
      },
    };
  }

  function exportJSONBackup() {
    const payload = KhoStorage.buildBackupPayload(App.state);
    const json = JSON.stringify(payload, null, 2);
    const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
    const stamp = KhoUtils.compactDate(KhoUtils.todayISO());
    KhoUtils.downloadBlob(blob, `Backup_Quan_Ly_Kho_${stamp}.json`);
    KhoUI.toast('Đã tải xuống file sao lưu JSON.', 'success');
  }

  async function importJSONBackup(file) {
    try {
      const text = await file.text();
      const restored = KhoStorage.parseBackupPayload(text);
      const ok = await KhoUI.confirmDialog({
        title: 'Khôi phục dữ liệu từ JSON',
        message: `File có ${restored.warehouses.length} kho, ${restored.products.length} mặt hàng và ${restored.documents.length} phiếu. Ghi đè dữ liệu hiện tại?`,
        confirmText: 'Khôi phục ngay',
      });
      if (!ok) return;
      pushAudit(restored, 'KHÔI PHỤC JSON', 'BACKUP', file.name, `Khôi phục từ ${file.name}`);
      App.state = restored;
      recomputeLedger();
      await KhoStorage.saveState(App.state, { preBackupPrefix: 'pre_restore' });
      renderApp();
      KhoUI.toast('Khôi phục dữ liệu thành công!', 'success');
    } catch (err) {
      KhoUI.toast(err.message || 'File JSON không hợp lệ.', 'error');
    }
  }

  function openSettingsModal() {
    const s = App.state.settings || {};
    const e = KhoUtils.escapeHTML;

    KhoUI.openModal({
      titleHTML: `${KhoIcons.svg('settings', 17)}<span>Sao lưu &amp; Cài đặt</span>`,
      bodyHTML: `
        <div style="margin-bottom:16px">
          <div class="fw-700" style="margin-bottom:8px">Sao lưu &amp; Dữ liệu</div>
          <div class="toolbar-group">
            <button class="btn btn-primary btn-sm" id="mdl-export-json">${KhoIcons.svg('download', 14)} Tải file sao lưu (.json)</button>
            <label class="btn btn-sm" style="cursor:pointer">
              ${KhoIcons.svg('upload', 14)} Khôi phục từ file (.json)
              <input type="file" id="mdl-import-json" accept=".json" style="display:none" />
            </label>
            <button class="btn btn-sm btn-outline-danger" id="mdl-reset-sample">${KhoIcons.svg('history', 14)} Khôi phục dữ liệu mẫu</button>
            <button class="btn btn-sm btn-danger" id="mdl-wipe-all">${KhoIcons.svg('trash', 14)} Xóa hết dữ liệu</button>
          </div>
        </div>

        <div style="border-top:1px solid var(--border);padding-top:14px">
          <div class="field" style="max-width:260px">
            <label class="field-label">Ngưỡng cảnh báo tồn tối thiểu</label>
            <input class="input num" type="number" min="0" step="1" id="cfg-min-stock" value="${s.defaultMinStock ?? 3}" />
          </div>
        </div>`,
      footerHTML: `
        <div></div>
        <div class="toolbar-group">
          <button class="btn" id="cfg-close">Đóng</button>
          <button class="btn btn-primary" id="cfg-save">${KhoIcons.svg('check', 14)} Lưu</button>
        </div>`,
      onMount: function (body, footer) {
        body.querySelector('#mdl-export-json').onclick = exportJSONBackup;
        body.querySelector('#mdl-import-json').onchange = function (ev) {
          const f = ev.target.files && ev.target.files[0];
          if (f) importJSONBackup(f);
          ev.target.value = '';
        };
        body.querySelector('#mdl-reset-sample').onclick = async function () {
          const ok = await KhoUI.confirmDialog({
            title: 'Khôi phục dữ liệu mẫu',
            message: 'Dữ liệu hiện tại sẽ được thay bằng dữ liệu mẫu ban đầu. Tiếp tục?',
            danger: true,
            confirmText: 'Khôi phục mẫu',
          });
          if (!ok) return;
          if (KhoViewDocs.clearAllTempDrafts) KhoViewDocs.clearAllTempDrafts();
          if (KhoViewMaster.clearOpeningTempDraft) KhoViewMaster.clearOpeningTempDraft();
          App.state = KhoStorage.normalizeState(KhoSampleData.create());
          recomputeLedger();
          await KhoStorage.saveState(App.state, { preBackupPrefix: 'pre_reset' });
          renderApp();
          KhoUI.toast('Đã khôi phục dữ liệu mẫu.', 'success');
        };
        body.querySelector('#mdl-wipe-all').onclick = async function () {
          const ok = await KhoUI.confirmDialog({
            title: 'Xóa hết dữ liệu',
            message: 'Toàn bộ Hàng hóa, Phiếu Nhập/Xuất/Chuyển kho/Kiểm kê, Đối tượng và Lịch sử sẽ bị xóa sạch (giữ lại 1 Kho chính để bạn bắt đầu nhập mới). Tiếp tục?',
            danger: true,
            confirmText: 'Xóa sạch dữ liệu',
          });
          if (!ok) return;
          if (KhoViewDocs.clearAllTempDrafts) KhoViewDocs.clearAllTempDrafts();
          if (KhoViewMaster.clearOpeningTempDraft) KhoViewMaster.clearOpeningTempDraft();
          App.state = KhoStorage.normalizeState({
            settings: App.state.settings,
            warehouses: [{ id: 'wh_chinh', code: 'KHO-CHINH', name: 'Kho chính', address: '', manager: '', note: '', active: true }],
            products: [],
            partners: [],
            documents: [],
            auditLogs: [],
          });
          recomputeLedger();
          await KhoStorage.saveState(App.state, { preBackupPrefix: 'pre_wipe' });
          renderApp();
          KhoUI.toast('Đã xóa sạch toàn bộ dữ liệu kho.', 'success');
        };
        footer.querySelector('#cfg-close').onclick = KhoUI.closeModal;
        footer.querySelector('#cfg-save').onclick = function () {
          const defaultMinStock = Math.max(0, Number(body.querySelector('#cfg-min-stock').value) || 0);
          KhoUI.closeModal();
          mutateState(function (draft) {
            draft.settings = Object.assign({}, draft.settings, { defaultMinStock: defaultMinStock });
          }, 'Đã lưu cài đặt.');
        };
      },
    });
  }

  function renderCurrentView() {
    const root = document.getElementById('view-root');
    if (!root) return;
    const ctx = buildContext();
    const r = App.route;
    if (r === 'dashboard') KhoViewDashboard.render(root, ctx);
    else if (r === 'PN' || r === 'PX') KhoViewDocs.render(root, ctx, r);
    else if (r === 'ops') KhoViewDocs.renderOps(root, ctx);
    else if (r === 'reports') KhoViewReports.render(root, ctx);
    else if (r === 'catalog') KhoViewMaster.render(root, ctx, 'catalog');
    updateSidebarBadges();
  }

  function renderApp() {
    const meta = ROUTE_META[App.route] || ROUTE_META.dashboard;
    const titleEl = document.getElementById('topbar-title');
    if (titleEl) titleEl.textContent = meta.title;

    document.querySelectorAll('.nav-btn[data-route]').forEach(function (btn) {
      btn.classList.toggle('active', btn.getAttribute('data-route') === App.route);
    });

    renderCurrentView();
  }

  function openMobileSidebar() {
    document.getElementById('sidebar').classList.add('open');
    document.getElementById('sidebar-overlay').classList.add('open');
  }

  function closeMobileSidebar() {
    document.getElementById('sidebar').classList.remove('open');
    document.getElementById('sidebar-overlay').classList.remove('open');
  }

  async function init() {
    if (typeof navigator !== 'undefined' && navigator.storage && typeof navigator.storage.persist === 'function') {
      try { navigator.storage.persist(); } catch (e) {}
    }
    const loaded = await KhoStorage.loadState(KhoSampleData.create);
    App.state = loaded.state;
    App.storageSource = loaded.source;
    recomputeLedger();

    document.querySelectorAll('.nav-btn[data-route]').forEach(function (btn) {
      btn.onclick = function () {
        App.route = btn.getAttribute('data-route');
        closeMobileSidebar();
        renderApp();
      };
    });

    const mobileBtn = document.getElementById('mobile-menu-btn');
    if (mobileBtn) mobileBtn.onclick = openMobileSidebar;
    const overlay = document.getElementById('sidebar-overlay');
    if (overlay) overlay.onclick = closeMobileSidebar;

    const modalClose = document.getElementById('modal-close-x');
    if (modalClose) modalClose.onclick = KhoUI.closeModal;

    document.addEventListener('keydown', function (ev) {
      if (ev.key === 'Escape') {
        if (KhoUI.hasOpenDropdown && KhoUI.hasOpenDropdown()) {
          KhoUI.closeAllDropdowns();
          return;
        }
        const bd = document.getElementById('modal-backdrop');
        if (bd && !bd.classList.contains('hidden')) {
          KhoUI.closeModal();
        }
      }
    });

    const qPN = document.getElementById('quick-btn-pn');
    if (qPN) {
      qPN.onclick = function () {
        App.route = 'PN';
        renderApp();
        KhoViewDocs.openDocumentModal(buildContext(), 'PN', null);
      };
    }
    const qPX = document.getElementById('quick-btn-px');
    if (qPX) {
      qPX.onclick = function () {
        App.route = 'PX';
        renderApp();
        KhoViewDocs.openDocumentModal(buildContext(), 'PX', null);
      };
    }

    const sbSettings = document.getElementById('sb-open-settings');
    if (sbSettings) sbSettings.onclick = openSettingsModal;

    renderApp();
  }

  document.addEventListener('DOMContentLoaded', init);
})(typeof window !== 'undefined' ? window : globalThis);
