/**
 * Các thành phần UI tái sử dụng: Toast, Modal, Confirm/Prompt Dialog,
 * Print Preview A4/A5 và Searchable SKU Combobox nhập liệu nhanh bằng bàn phím.
 */
(function (global) {
  'use strict';

  const UI = {};

  UI.toast = function (message, type, duration) {
    const stack = document.getElementById('toast-stack');
    if (!stack) return;
    const item = document.createElement('div');
    item.className = `toast-item toast-${type || 'info'}`;
    const iconName = type === 'success' ? 'check' : type === 'error' ? 'alert' : 'package';
    item.innerHTML = `${KhoIcons.svg(iconName, 16)}<span>${KhoUtils.escapeHTML(message)}</span>`;
    stack.appendChild(item);
    const ms = Number(duration) || (type === 'error' ? 5500 : 3800);
    setTimeout(function () {
      if (item.parentNode) item.parentNode.removeChild(item);
    }, ms);
  };

  let activeDropdownCleanup = null;
  UI.hasOpenDropdown = function () {
    return !!activeDropdownCleanup;
  };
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
      if (activeDropdownCleanup === destroyDropdown) activeDropdownCleanup = null;
    }

    function positionDropdown() {
      if (!dropdown) return;
      const rect = inputEl.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom;
      const width = Math.min(Math.max(300, rect.width + 110), window.innerWidth - 16);
      dropdown.style.width = width + 'px';
      dropdown.style.left = Math.max(8, Math.min(rect.left, window.innerWidth - width - 8)) + 'px';
      if (spaceBelow < 230 && rect.top > 240) {
        dropdown.style.top = 'auto';
        dropdown.style.bottom = (window.innerHeight - rect.top + 4) + 'px';
      } else {
        dropdown.style.bottom = 'auto';
        dropdown.style.top = (rect.bottom + 4) + 'px';
      }
    }

    function renderOptions(showAllOnExact) {
      if (!dropdown) return;
      const rawVal = String(inputEl.value || '').trim();
      const q = KhoUtils.normalizeText(rawVal);
      const baseList = typeof (opts && opts.sortFn) === 'function'
        ? (products || []).slice().sort(opts.sortFn)
        : (products || []);

      const isExactSku = !!q && baseList.some(function (p) {
        return KhoUtils.normalizeText(p.sku) === q;
      });
      filtered = (showAllOnExact && isExactSku) || !q
        ? baseList.slice(0, 40)
        : baseList.filter(function (p) {
            const hay = KhoUtils.normalizeText(`${p.sku} ${p.name} ${p.altName || ''} ${p.locationShelf || ''} ${p.locationBox || ''}`);
            return hay.includes(q);
          }).slice(0, 40);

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
              ${p.unit ? `<span class="badge badge-neutral">${e(p.unit)}</span>` : ''}
            </div>
            ${p.altName ? `<div style="font-size:11.5px;color:#475569">Tên truyền thống: ${e(p.altName)}</div>` : ''}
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

    function openDropdown(showAllOnExact) {
      UI.closeAllDropdowns();
      dropdown = document.createElement('div');
      dropdown.className = 'sku-dropdown';
      document.body.appendChild(dropdown);
      activeDropdownCleanup = destroyDropdown;
      positionDropdown();
      renderOptions(showAllOnExact);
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
      openDropdown(true);
    });

    inputEl.addEventListener('input', function () {
      hiIdx = allowCustom ? -1 : 0;
      if (!dropdown) openDropdown(false);
      else renderOptions(false);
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

  /**
   * Combobox chọn nhanh hoặc tự gõ tên mới (dùng cho Kho mới, Nhà cung cấp mới trên Phiếu Nhập).
   * items: [{ id, label, sub }]
   */
  UI.attachQuickCombobox = function (inputEl, getItemsFn, onSelect, options) {
    if (!inputEl) return;
    const opts = options || {};
    const newHintPrefix = opts.newHintPrefix || 'Tự lưu mới';
    let dropdown = null;
    let filtered = [];
    let hiIdx = -1;

    function destroyDropdown() {
      if (dropdown && dropdown.parentNode) dropdown.parentNode.removeChild(dropdown);
      dropdown = null;
      window.removeEventListener('scroll', positionDropdown, true);
      document.removeEventListener('mousedown', handleOutside);
      if (activeDropdownCleanup === destroyDropdown) activeDropdownCleanup = null;
    }

    function positionDropdown() {
      if (!dropdown) return;
      const rect = inputEl.getBoundingClientRect();
      const minW = opts.minWidth || 210;
      const width = Math.min(Math.max(rect.width, minW), window.innerWidth - 16);
      let left = rect.left;
      if (left + width > window.innerWidth - 8) left = Math.max(8, window.innerWidth - width - 8);
      dropdown.style.left = left + 'px';
      dropdown.style.width = width + 'px';
      dropdown.style.minWidth = minW + 'px';
      const spaceBelow = window.innerHeight - rect.bottom;
      if (spaceBelow < 180 && rect.top > 200) {
        dropdown.style.top = 'auto';
        dropdown.style.bottom = (window.innerHeight - rect.top + 4) + 'px';
      } else {
        dropdown.style.bottom = 'auto';
        dropdown.style.top = (rect.bottom + 4) + 'px';
      }
    }

    function renderOptions(showAll) {
      if (!dropdown) return;
      const items = typeof getItemsFn === 'function' ? (getItemsFn() || []) : [];
      const rawVal = String(inputEl.value || '').trim();
      const q = KhoUtils.normalizeText(rawVal);
      const exactMatch = items.some(function (it) {
        return KhoUtils.normalizeText(it.label) === q || (it.sub && KhoUtils.normalizeText(it.sub) === q);
      });

      filtered = (showAll || !q || exactMatch)
        ? items.slice(0, 35)
        : items.filter(function (it) {
            return KhoUtils.normalizeText(`${it.label} ${it.sub || ''}`).includes(q);
          }).slice(0, 35);

      if (hiIdx >= filtered.length) hiIdx = -1;
      const e = KhoUtils.escapeHTML;
      const rowsHTML = filtered.map(function (it, i) {
        const isCur = rawVal && KhoUtils.normalizeText(it.label) === q;
        return `
          <div class="sku-option ${i === hiIdx ? 'highlighted' : ''}" data-idx="${i}">
            <div class="sku-option-top">
              <span>${e(it.label)}</span>
              ${isCur ? '<span class="badge badge-success">Đang chọn</span>' : (it.sub ? `<span class="muted" style="font-size:11px">${e(it.sub)}</span>` : '')}
            </div>
          </div>`;
      }).join('');

      const createHTML = (rawVal && !exactMatch)
        ? `<div class="sku-option" data-create-custom="1" style="border-top:1px solid var(--border);background:#f0fdf4">
             <div class="sku-option-top" style="color:#047857">
               <span>+ ${e(newHintPrefix)}: "${e(rawVal)}"</span>
             </div>
           </div>`
        : '';

      if (!rowsHTML && !createHTML) {
        if (opts.hideWhenEmpty) {
          destroyDropdown();
          return;
        }
        dropdown.innerHTML = '<div class="sku-option"><div class="muted">Gõ tên mới để tự động tạo &amp; lưu</div></div>';
        return;
      }

      dropdown.innerHTML = rowsHTML + createHTML;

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
      const createEl = dropdown.querySelector('[data-create-custom]');
      if (createEl) {
        createEl.onmousedown = function (ev) {
          ev.preventDefault();
          destroyDropdown();
          onSelect({ id: '', label: rawVal, isCustom: true });
        };
      }
    }

    function openDropdown(showAll) {
      if (inputEl.disabled || inputEl.readOnly) return;
      UI.closeAllDropdowns();
      dropdown = document.createElement('div');
      dropdown.className = 'sku-dropdown quick-dropdown';
      document.body.appendChild(dropdown);
      activeDropdownCleanup = destroyDropdown;
      positionDropdown();
      renderOptions(showAll);
      window.addEventListener('scroll', positionDropdown, true);
      document.addEventListener('mousedown', handleOutside);
    }

    function handleOutside(ev) {
      if (ev.target !== inputEl && (!dropdown || !dropdown.contains(ev.target))) {
        destroyDropdown();
      }
    }

    inputEl.addEventListener('focus', function () {
      if (inputEl.disabled || inputEl.readOnly) return;
      if (opts.selectOnFocus && typeof inputEl.select === 'function') {
        inputEl.select();
      }
      hiIdx = -1;
      openDropdown(true);
    });

    inputEl.addEventListener('click', function () {
      if (!dropdown && !inputEl.disabled && !inputEl.readOnly) {
        hiIdx = -1;
        openDropdown(true);
      }
    });

    inputEl.addEventListener('input', function () {
      if (inputEl.disabled || inputEl.readOnly) return;
      hiIdx = -1;
      if (!dropdown) openDropdown(false);
      else renderOptions(false);
    });

    inputEl.addEventListener('keydown', function (ev) {
      if (ev.key === 'Tab' || ev.key === 'Escape') {
        destroyDropdown();
        return;
      }
      if (!dropdown) return;
      if (ev.key === 'ArrowDown') {
        ev.preventDefault();
        if (filtered.length > 0) {
          hiIdx = (hiIdx + 1) % filtered.length;
          renderOptions(false);
        }
      } else if (ev.key === 'ArrowUp') {
        ev.preventDefault();
        if (filtered.length > 0) {
          hiIdx = hiIdx <= 0 ? filtered.length - 1 : hiIdx - 1;
          renderOptions(false);
        }
      } else if (ev.key === 'Enter') {
        ev.preventDefault();
        if (filtered.length > 0 && hiIdx >= 0) {
          const chosen = filtered[hiIdx];
          destroyDropdown();
          onSelect(chosen);
        } else {
          destroyDropdown();
        }
        if (typeof opts.onEnter === 'function') opts.onEnter();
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
