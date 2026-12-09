/**
 * Tiện ích chung: định dạng số Việt Nam (1.000.000), ngày tháng,
 * đọc số thành chữ tiếng Việt, sinh mã phiếu và parse CSV.
 */
(function (global) {
  'use strict';

  const Utils = {};

  Utils.uid = function (prefix) {
    const p = prefix ? prefix + '_' : '';
    return p + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
  };

  Utils.todayISO = function () {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  };

  Utils.firstDayOfMonthISO = function (dateStr) {
    const base = dateStr || Utils.todayISO();
    return base.slice(0, 7) + '-01';
  };

  Utils.nowTimestamp = function () {
    return new Date().toISOString();
  };

  Utils.formatDateVN = function (isoDate) {
    if (!isoDate) return '';
    const parts = String(isoDate).slice(0, 10).split('-');
    if (parts.length !== 3) return isoDate;
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  };

  Utils.formatDateTimeVN = function (isoDateTime) {
    if (!isoDateTime) return '';
    const d = new Date(isoDateTime);
    if (isNaN(d.getTime())) return String(isoDateTime);
    const dd = String(d.getDate()).padStart(2, '0');
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const yyyy = d.getFullYear();
    const hh = String(d.getHours()).padStart(2, '0');
    const mi = String(d.getMinutes()).padStart(2, '0');
    return `${dd}/${mm}/${yyyy} ${hh}:${mi}`;
  };

  Utils.compactDate = function (isoDate) {
    return String(isoDate || Utils.todayISO()).slice(0, 10).replace(/-/g, '');
  };

  /**
   * Định dạng số nguyên/tiền tệ ngăn cách hàng nghìn bằng dấu chấm: 1.000.000
   */
  Utils.formatMoney = function (val) {
    const num = Math.round(Number(val) || 0);
    const sign = num < 0 ? '-' : '';
    const abs = Math.abs(num);
    return sign + abs.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  };

  /**
   * Định dạng số lượng: giữ nguyên số nguyên hoặc tối đa 3 số thập phân (dùng dấu phẩy)
   */
  Utils.formatQty = function (val) {
    const num = Number(val) || 0;
    const rounded = Math.round(num * 1000) / 1000;
    if (Math.abs(rounded) < 1e-9) return '0';
    const sign = rounded < 0 ? '-' : '';
    const parts = Math.abs(rounded).toString().split('.');
    const intFormatted = parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.');
    return parts[1] ? `${sign}${intFormatted},${parts[1]}` : `${sign}${intFormatted}`;
  };

  /**
   * Parse số nhập từ ô input hoặc Excel (hỗ trợ 1.000.000 hoặc 1,000,000 hoặc 2,5)
   */
  Utils.parseNumber = function (raw, fallback) {
    if (typeof raw === 'number') return isFinite(raw) ? raw : (fallback || 0);
    if (raw === null || raw === undefined) return fallback || 0;
    let s = String(raw).trim();
    if (!s) return fallback || 0;
    s = s.replace(/\s+/g, '');
    // Nếu có cả dấu chấm và dấu phẩy -> nhận diện định dạng VN (1.234,56) vs US (1,234.56)
    if (s.includes('.') && s.includes(',')) {
      if (s.lastIndexOf(',') > s.lastIndexOf('.')) {
        s = s.replace(/\./g, '').replace(',', '.');
      } else {
        s = s.replace(/,/g, '');
      }
    } else if (s.includes(',')) {
      // Nếu dạng 1,000,000 (nhiều hơn 1 dấu phẩy hoặc phần sau có đúng 3 số và >0)
      if (/^-?\d{1,3}(,\d{3})+$/.test(s)) {
        s = s.replace(/,/g, '');
      } else {
        s = s.replace(',', '.');
      }
    } else if (s.includes('.')) {
      if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) {
        s = s.replace(/\./g, '');
      }
    }
    const n = Number(s);
    return isFinite(n) ? n : (fallback || 0);
  };

  Utils.escapeHTML = function (str) {
    if (str === null || str === undefined) return '';
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  };

  Utils.normalizeText = function (str) {
    return String(str || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .trim();
  };

  Utils.formatLocation = function (product) {
    if (!product) return '';
    const shelf = (product.locationShelf || '').trim();
    const box = (product.locationBox || '').trim();
    if (shelf && box) return `${shelf} - ${box}`;
    return shelf || box || (product.locationNote || '').trim() || '—';
  };

  /**
   * Sinh số phiếu tự động theo mẫu PREFIX-YYYYMMDD-XXX (VD: PN-20261207-001)
   */
  Utils.generateDocNo = function (prefix, docDate, existingDocs) {
    const compact = Utils.compactDate(docDate);
    const head = `${prefix}-${compact}-`;
    let maxSeq = 0;
    (existingDocs || []).forEach(function (doc) {
      if (doc && typeof doc.docNo === 'string' && doc.docNo.startsWith(head)) {
        const tail = doc.docNo.slice(head.length);
        const n = parseInt(tail, 10);
        if (!isNaN(n) && n > maxSeq) maxSeq = n;
      }
    });
    return head + String(maxSeq + 1).padStart(3, '0');
  };

  /**
   * Đọc số tiền VND thành chữ tiếng Việt chuẩn để in phiếu A4/A5
   */
  Utils.numberToVietnameseWords = function (amount) {
    const num = Math.round(Math.abs(Number(amount) || 0));
    if (num === 0) return 'Không đồng';
    const digits = ['không', 'một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín'];
    const scales = ['', 'nghìn', 'triệu', 'tỷ', 'nghìn tỷ', 'triệu tỷ'];

    function readThree(n, showZeroHundred) {
      const h = Math.floor(n / 100);
      const t = Math.floor((n % 100) / 10);
      const u = n % 10;
      const parts = [];
      if (h > 0 || showZeroHundred) {
        parts.push(digits[h] + ' trăm');
      }
      if (t > 1) {
        parts.push(digits[t] + ' mươi');
        if (u === 1) parts.push('mốt');
        else if (u === 5) parts.push('lăm');
        else if (u > 0) parts.push(digits[u]);
      } else if (t === 1) {
        parts.push('mười');
        if (u === 5) parts.push('lăm');
        else if (u > 0) parts.push(digits[u]);
      } else if (t === 0 && u > 0) {
        if (h > 0 || showZeroHundred) parts.push('lẻ');
        parts.push(digits[u]);
      }
      return parts.join(' ');
    }

    const groups = [];
    let temp = num;
    while (temp > 0) {
      groups.push(temp % 1000);
      temp = Math.floor(temp / 1000);
    }

    const words = [];
    for (let i = groups.length - 1; i >= 0; i--) {
      const g = groups[i];
      if (g > 0) {
        const showZero = i < groups.length - 1;
        words.push(readThree(g, showZero) + (scales[i] ? ' ' + scales[i] : ''));
      }
    }
    const sentence = words.join(' ').replace(/\s+/g, ' ').trim();
    const capitalized = sentence.charAt(0).toUpperCase() + sentence.slice(1);
    return (Number(amount) < 0 ? 'Âm ' + capitalized.toLowerCase() : capitalized) + ' đồng';
  };

  /**
   * Parse CSV (hỗ trợ dấu phẩy hoặc chấm phẩy, UTF-8 BOM, chuỗi bọc ngoặc kép)
   */
  Utils.parseCSV = function (text) {
    if (!text) return [];
    const clean = String(text).replace(/^\uFEFF/, '');
    const firstLine = clean.split(/\r?\n/)[0] || '';
    const commaCount = (firstLine.match(/,/g) || []).length;
    const semiCount = (firstLine.match(/;/g) || []).length;
    const delim = semiCount > commaCount ? ';' : ',';

    const rows = [];
    let row = [];
    let cell = '';
    let inQuotes = false;

    for (let i = 0; i < clean.length; i++) {
      const ch = clean[i];
      if (inQuotes) {
        if (ch === '"') {
          if (clean[i + 1] === '"') {
            cell += '"';
            i++;
          } else {
            inQuotes = false;
          }
        } else {
          cell += ch;
        }
      } else {
        if (ch === '"') {
          inQuotes = true;
        } else if (ch === delim) {
          row.push(cell.trim());
          cell = '';
        } else if (ch === '\r') {
          // skip
        } else if (ch === '\n') {
          row.push(cell.trim());
          if (row.some(function (c) { return c !== ''; })) rows.push(row);
          row = [];
          cell = '';
        } else {
          cell += ch;
        }
      }
    }
    if (cell.length > 0 || row.length > 0) {
      row.push(cell.trim());
      if (row.some(function (c) { return c !== ''; })) rows.push(row);
    }
    return rows;
  };

  Utils.DEFAULT_UNITS = [];

  Utils.getUnitSuggestions = function (state, extraUnits) {
    const seen = {};
    const out = [];
    function add(u) {
      const clean = String(u || '').trim();
      if (!clean) return;
      const key = Utils.normalizeText(clean);
      if (seen[key]) return;
      seen[key] = true;
      out.push(clean);
    }
    ((state && state.products) || []).forEach(function (p) { add(p && p.unit); });
    (extraUnits || []).forEach(add);
    return out;
  };

  Utils.downloadBlob = function (blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 300);
  };

  global.KhoUtils = Utils;
})(typeof window !== 'undefined' ? window : globalThis);
