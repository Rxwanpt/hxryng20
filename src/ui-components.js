/**
 * Các thành phần UI tái sử dụng: Toast, Modal, Confirm/Prompt Dialog,
 * Print Preview A4/A5 và Searchable SKU Combobox nhập liệu nhanh bằng bàn phím.
 */
(function (global) {
  'use strict';

  const UI = {};

  UI.toast = function (message, type) {
    const stack = document.getElementById('toast-stack');
    if (!stack) return;
    const item = document.createElement('div');
    item.className = `toast-item toast-${type || 'info'}`;
    const iconName = type === 'success' ? 'check' : type === 'error' ? 'alert' : 'package';
    item.innerHTML = `${KhoIcons.svg(iconName, 16)}<span>${KhoUtils.escapeHTML(message)}</span>`;
    stack.appendChild(item);
    setTimeout(function () {
      if (item.parentNode) item.parentNode.removeChild(item);
    }, 3800);
  };

  let activeDropdownCleanup = null;
  UI.closeAllDropdowns = function () {
    if (activeDropdownCleanup) {
      activeDropdownCleanup();
      activeDropdownCleanup = null;
    }
  };

  UI.openModal = function (opts) {
    UI.closeAllDropdowns();
    const backdrop = document.getElementById('modal-backdrop');
    const card = document.getElementById('modal-card');
    const titleEl = document.getElementById('modal-title');
    const bodyEl = document.getElementById('modal-body');
    const footerEl = document.getElementById('modal-footer');
    if (!backdrop || !card) return;

    card.className = 'modal-card' + (opts.size ? ' modal-' + opts.size : '');
    titleEl.innerHTML = opts.titleHTML || KhoUtils.escapeHTML(opts.title || '');
    bodyEl.innerHTML = opts.bodyHTML || '';
    if (opts.footerHTML) {
      footerEl.innerHTML = opts.footerHTML;
      footerEl.style.display = 'flex';
    } else {
      footerEl.innerHTML = '';
      footerEl.style.display = 'none';
    }

    backdrop.classList.remove('hidden');
    if (typeof opts.onMount === 'function') {
      opts.onMount(bodyEl, footerEl);
    }
  };

  UI.closeModal = function () {
    UI.closeAllDropdowns();
    const backdrop = document.getElementById('modal-backdrop');
    if (backdrop) backdrop.classList.add('hidden');
  };

  UI.confirmDialog = function (opts) {
    return new Promise(function (resolve) {
      const e = KhoUtils.escapeHTML;
      const danger = opts.danger ? 'btn-danger' : 'btn-primary';
      const needInput = !!opts.inputLabel;
      UI.openModal({
        titleHTML: `${KhoIcons.svg(opts.danger ? 'alert' : 'check', 17)}<span>${e(opts.title || 'Xác nhận')}</span>`,
        bodyHTML: `
          <p style="margin:0 0 12px">${e(opts.message || '')}</p>
          ${needInput ? `
            <div class="field">
              <label class="field-label">${e(opts.inputLabel)}</label>
              <input id="confirm-reason-input" class="input" placeholder="${e(opts.inputPlaceholder || '')}" value="${e(opts.defaultValue || '')}" />
            </div>` : ''}`,
        footerHTML: `
          <div></div>
          <div class="toolbar-group">
            <button class="btn" id="dlg-cancel-btn">Đóng</button>
            <button class="btn ${danger}" id="dlg-ok-btn">${e(opts.confirmText || 'Xác nhận')}</button>
          </div>`,
        onMount: function (body, footer) {
          const inp = body.querySelector('#confirm-reason-input');
          if (inp) inp.focus();
          footer.querySelector('#dlg-cancel-btn').onclick = function () {
            UI.closeModal();
            resolve(needInput ? null : false);
          };
          footer.querySelector('#dlg-ok-btn').onclick = function () {
            const val = inp ? inp.value.trim() : true;
            if (needInput && opts.required && !val) {
              UI.toast('Vui lòng nhập đầy đủ lý do.', 'warning');
              inp.focus();
              return;
            }
            UI.closeModal();
            resolve(val);
          };
        },
      });
    });
  };

  /**
   * Modal Xem trước & In phiếu khổ A4 / A5
   */
  UI.openPrintModal = function (doc, state, onSavePaperSize) {
    let paperSize = (state.settings && state.settings.paperSize) || 'A4';

    function renderBody() {
      return `
        <div class="toolbar" style="margin-bottom:10px">
          <div class="toolbar-group">
            <span class="fw-600">Khổ giấy in:</span>
            <button class="pill-btn ${paperSize === 'A4' ? 'active' : ''}" data-paper="A4">Khổ A4 (210mm)</button>
            <button class="pill-btn ${paperSize === 'A5' ? 'active' : ''}" data-paper="A5">Khổ A5 (148mm)</button>
          </div>
          <div class="muted" style="font-size:12px">Mẹo: Chọn "Lưu dưới dạng PDF" trong hộp thoại in để xuất PDF.</div>
        </div>
        <div class="print-preview-wrap" id="print-preview-holder">
          ${KhoPrint.renderDocumentHTML(doc, state, paperSize)}
        </div>`;
    }

    UI.openModal({
      titleHTML: `${KhoIcons.svg('printer', 17)}<span>Xem trước & In phiếu ${KhoUtils.escapeHTML(doc.docNo)}</span>`,
      size: 'xl',
      bodyHTML: renderBody(),
      footerHTML: `
        <div class="muted" style="font-size:12px">Đầy đủ thông tin chứng từ & khung ký xác nhận</div>
        <div class="toolbar-group">
          <button class="btn" id="btn-print-close">Đóng</button>
          <button class="btn btn-primary" id="btn-print-exec">${KhoIcons.svg('printer', 15)} In phiếu / Xuất PDF</button>
        </div>`,
      onMount: function (body, footer) {
        function bindPaperButtons() {
          body.querySelectorAll('[data-paper]').forEach(function (btn) {
            btn.onclick = function () {
              paperSize = btn.getAttribute('data-paper');
              if (typeof onSavePaperSize === 'function') onSavePaperSize(paperSize);
              body.innerHTML = renderBody();
              bindPaperButtons();
            };
          });
        }
        bindPaperButtons();

        footer.querySelector('#btn-print-close').onclick = UI.closeModal;
        footer.querySelector('#btn-print-exec').onclick = function () {
          const printRoot = document.getElementById('print-root');
          if (!printRoot) return;
          printRoot.innerHTML = KhoPrint.renderDocumentHTML(doc, state, paperSize);
          let styleTag = document.getElementById('dynamic-page-style');
          if (!styleTag) {
            styleTag = document.createElement('style');
            styleTag.id = 'dynamic-page-style';
            document.head.appendChild(styleTag);
          }
          styleTag.textContent = paperSize === 'A5'
            ? '@page { size: A5 landscape; margin: 8mm; }'
            : '@page { size: A4 portrait; margin: 12mm; }';
          window.print();
        };
      },
    });
  };

  /**
   * Searchable SKU Combobox gắn vào input text trong bảng nhập liệu nhanh
   */
  UI.attachSkuCombobox = function (inputEl, products, getExtraInfoFn, onSelect, opts) {
    if (!inputEl) return;
    const allowCustom = !!(opts && opts.allowCustom);
    let dropdown = null;
    let filtered = [];
    let hiIdx = allowCustom ? -1 : 0;

    function destroyDropdown() {
      if (dropdown && dropdown.parentNode) dropdown.parentNode.removeChild(dropdown);
      dropdown = null;
      window.removeEventListener('scroll', positionDropdown, true);
      document.removeEventListener('mousedown', handleOutside);
    }

    function positionDropdown() {
      if (!dropdown) return;
      const rect = inputEl.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom;
      dropdown.style.left = Math.max(8, Math.min(rect.left, window.innerWidth - 340)) + 'px';
      dropdown.style.width = Math.max(320, rect.width + 130) + 'px';
      if (spaceBelow < 230 && rect.top > 240) {
        dropdown.style.top = 'auto';
        dropdown.style.bottom = (window.innerHeight - rect.top + 4) + 'px';
      } else {
        dropdown.style.bottom = 'auto';
        dropdown.style.top = (rect.bottom + 4) + 'px';
      }
    }

    function renderOptions() {
      if (!dropdown) return;
      const q = KhoUtils.normalizeText(inputEl.value);
      filtered = (products || []).filter(function (p) {
        if (!q) return true;
        const hay = KhoUtils.normalizeText(`${p.sku} ${p.name} ${p.locationShelf || ''} ${p.locationBox || ''}`);
        return hay.includes(q);
      }).slice(0, 35);

      if (hiIdx >= filtered.length) hiIdx = allowCustom ? -1 : 0;
      if (filtered.length === 0) {
        dropdown.innerHTML = allowCustom
          ? '<div class="sku-option"><div class="muted">Mã mới — nhập Tên hàng bên cạnh, hệ thống tự lưu vào danh mục</div></div>'
          : '<div class="sku-option"><div class="muted">Không tìm thấy mã hàng phù hợp</div></div>';
        return;
      }

      const e = KhoUtils.escapeHTML;
      dropdown.innerHTML = filtered.map(function (p, i) {
        const extra = typeof getExtraInfoFn === 'function' ? getExtraInfoFn(p) : '';
        return `
          <div class="sku-option ${i === hiIdx ? 'highlighted' : ''}" data-idx="${i}">
            <div class="sku-option-top">
              <span>${e(p.sku)} — ${e(p.name)}</span>
              <span class="badge badge-neutral">${e(p.unit)}</span>
            </div>
            <div class="sku-option-sub">
              <span>Vị trí: ${e(KhoUtils.formatLocation(p))}</span>
              <span>${e(extra)}</span>
            </div>
          </div>`;
      }).join('');

      dropdown.querySelectorAll('.sku-option[data-idx]').forEach(function (el) {
        el.onmousedown = function (ev) {
          ev.preventDefault();
          const idx = parseInt(el.getAttribute('data-idx'), 10);
          if (filtered[idx]) {
            destroyDropdown();
            onSelect(filtered[idx]);
          }
        };
      });
    }

    function openDropdown() {
      UI.closeAllDropdowns();
      dropdown = document.createElement('div');
      dropdown.className = 'sku-dropdown';
      document.body.appendChild(dropdown);
      activeDropdownCleanup = destroyDropdown;
      positionDropdown();
      renderOptions();
      window.addEventListener('scroll', positionDropdown, true);
      document.addEventListener('mousedown', handleOutside);
    }

    function handleOutside(ev) {
      if (ev.target !== inputEl && (!dropdown || !dropdown.contains(ev.target))) {
        destroyDropdown();
      }
    }

    inputEl.addEventListener('focus', function () {
      hiIdx = allowCustom ? -1 : 0;
      openDropdown();
    });

    inputEl.addEventListener('input', function () {
      hiIdx = allowCustom ? -1 : 0;
      if (!dropdown) openDropdown();
      else renderOptions();
    });

    inputEl.addEventListener('keydown', function (ev) {
      if (ev.key === 'Tab') {
        destroyDropdown();
        return;
      }
      if (!dropdown) return;
      if (ev.key === 'ArrowDown') {
        ev.preventDefault();
        if (filtered.length > 0) {
          hiIdx = (hiIdx + 1) % filtered.length;
          renderOptions();
        }
      } else if (ev.key === 'ArrowUp') {
        ev.preventDefault();
        if (filtered.length > 0) {
          hiIdx = hiIdx <= 0 ? filtered.length - 1 : hiIdx - 1;
          renderOptions();
        }
      } else if (ev.key === 'Enter') {
        if (filtered.length > 0 && (hiIdx >= 0 || !allowCustom)) {
          ev.preventDefault();
          const chosen = filtered[hiIdx >= 0 ? hiIdx : 0];
          destroyDropdown();
          onSelect(chosen);
        } else if (allowCustom) {
          destroyDropdown();
          if (typeof opts.onCustomEnter === 'function') opts.onCustomEnter();
        }
      } else if (ev.key === 'Escape') {
        destroyDropdown();
      }
    });
  };

  UI.paginate = function (list, page, pageSize) {
    const arr = Array.isArray(list) ? list : [];
    const size = pageSize || 30;
    const totalItems = arr.length;
    const totalPages = Math.max(1, Math.ceil(totalItems / size));
    const safePage = Math.max(1, Math.min(Number(page) || 1, totalPages));
    const start = (safePage - 1) * size;
    return {
      items: arr.slice(start, start + size),
      page: safePage,
      totalPages: totalPages,
      totalItems: totalItems,
      startIdx: start,
    };
  };

  UI.renderPagerHTML = function (pagerId, pg) {
    if (!pg || pg.totalPages <= 1) return '';
    return `
      <div class="pager-bar" id="${pagerId}">
        <span class="muted" style="font-size:12px">Trang <strong>${pg.page}</strong>/${pg.totalPages} (${pg.totalItems} dòng)</span>
        <div class="toolbar-group" style="gap:4px">
          <button class="btn btn-xs" data-pg="${pg.page - 1}" ${pg.page <= 1 ? 'disabled' : ''}>← Trước</button>
          <button class="btn btn-xs" data-pg="${pg.page + 1}" ${pg.page >= pg.totalPages ? 'disabled' : ''}>Sau →</button>
        </div>
      </div>`;
  };

  UI.bindPager = function (container, pagerId, onChange) {
    const bar = container.querySelector('#' + pagerId);
    if (!bar) return;
    bar.querySelectorAll('[data-pg]').forEach(function (btn) {
      btn.onclick = function () {
        if (btn.disabled) return;
        const p = parseInt(btn.getAttribute('data-pg'), 10);
        if (p >= 1) onChange(p);
      };
    });
  };

  global.KhoUI = UI;
})(typeof window !== 'undefined' ? window : globalThis);
