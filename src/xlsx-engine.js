/**
 * Engine đọc & xuất file Excel (.xlsx) chuẩn OOXML thuần JavaScript (không cần thư viện ngoài / CDN):
 * - Xuất Báo cáo Tổng hợp N-X-T giữ nguyên bố cục tiêu đề 2 tầng (merged cells), viền, màu nền, định dạng số #,##0
 * - Xuất file Excel mẫu nhập Danh mục hàng hóa & tồn đầu kỳ
 * - Đọc file .xlsx (hỗ trợ cả ZIP STORED & DEFLATE qua DecompressionStream) và .csv để import hàng hóa + tồn đầu
 */
(function (global) {
  'use strict';

  const XlsxEngine = {};

  // ---- UTF-8 & CRC32 Helpers (hoạt động cả trên Browser lẫn JSC) ----
  function encodeUTF8(str) {
    if (typeof TextEncoder !== 'undefined') {
      return new TextEncoder().encode(str);
    }
    const bytes = [];
    for (let i = 0; i < str.length; i++) {
      let code = str.charCodeAt(i);
      if (code >= 0xd800 && code <= 0xdbff && i + 1 < str.length) {
        const next = str.charCodeAt(i + 1);
        if (next >= 0xdc00 && next <= 0xdfff) {
          code = 0x10000 + ((code - 0xd800) << 10) + (next - 0xdc00);
          i++;
        }
      }
      if (code < 0x80) {
        bytes.push(code);
      } else if (code < 0x800) {
        bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
      } else if (code < 0x10000) {
        bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f));
      } else {
        bytes.push(
          0xf0 | (code >> 18),
          0x80 | ((code >> 12) & 0x3f),
          0x80 | ((code >> 6) & 0x3f),
          0x80 | (code & 0x3f)
        );
      }
    }
    return new Uint8Array(bytes);
  }

  function decodeUTF8(uint8) {
    if (typeof TextDecoder !== 'undefined') {
      return new TextDecoder('utf-8').decode(uint8);
    }
    let out = '';
    let i = 0;
    while (i < uint8.length) {
      const b0 = uint8[i++];
      if (b0 < 0x80) {
        out += String.fromCharCode(b0);
      } else if ((b0 & 0xe0) === 0xc0) {
        const b1 = uint8[i++] & 0x3f;
        out += String.fromCharCode(((b0 & 0x1f) << 6) | b1);
      } else if ((b0 & 0xf0) === 0xe0) {
        const b1 = uint8[i++] & 0x3f;
        const b2 = uint8[i++] & 0x3f;
        out += String.fromCharCode(((b0 & 0x0f) << 12) | (b1 << 6) | b2);
      } else {
        const b1 = uint8[i++] & 0x3f;
        const b2 = uint8[i++] & 0x3f;
        const b3 = uint8[i++] & 0x3f;
        const cp = (((b0 & 0x07) << 18) | (b1 << 12) | (b2 << 6) | b3) - 0x10000;
        out += String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 0x3ff));
      }
    }
    return out;
  }

  const CRC_TABLE = (function () {
    const tbl = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) {
        c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      }
      tbl[n] = c >>> 0;
    }
    return tbl;
  })();

  function crc32(bytes) {
    let crc = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) {
      crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  function escapeXML(val) {
    return String(val === null || val === undefined ? '' : val)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;');
  }

  function unescapeXML(str) {
    return String(str || '')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'")
      .replace(/&#(\d+);/g, function (_, d) { return String.fromCharCode(parseInt(d, 10)); })
      .replace(/&#x([0-9a-fA-F]+);/g, function (_, h) { return String.fromCharCode(parseInt(h, 16)); })
      .replace(/&amp;/g, '&');
  }

  function colIndexToLetter(idx0) {
    let n = idx0 + 1;
    let s = '';
    while (n > 0) {
      const rem = (n - 1) % 26;
      s = String.fromCharCode(65 + rem) + s;
      n = Math.floor((n - 1) / 26);
    }
    return s;
  }

  function colLetterToIndex(letters) {
    let idx = 0;
    const up = letters.toUpperCase();
    for (let i = 0; i < up.length; i++) {
      idx = idx * 26 + (up.charCodeAt(i) - 64);
    }
    return idx - 1;
  }

  // ---- ZIP Writer (PKZIP 2.0 STORED) ----
  function buildZip(entries) {
    const localParts = [];
    const centralParts = [];
    let offset = 0;

    for (let i = 0; i < entries.length; i++) {
      const nameBytes = encodeUTF8(entries[i].name);
      const dataBytes = typeof entries[i].content === 'string'
        ? encodeUTF8(entries[i].content)
        : entries[i].content;
      const crc = crc32(dataBytes);
      const size = dataBytes.length;

      // Local File Header (30 bytes + name)
      const lh = new Uint8Array(30 + nameBytes.length);
      const lv = new DataView(lh.buffer);
      lv.setUint32(0, 0x04034b50, true);
      lv.setUint16(4, 20, true); // version needed
      lv.setUint16(6, 0x0800, true); // UTF-8 filename flag
      lv.setUint16(8, 0, true); // method 0 = STORED
      lv.setUint16(10, 0, true);
      lv.setUint16(12, 0x5421, true);
      lv.setUint32(14, crc, true);
      lv.setUint32(18, size, true);
      lv.setUint32(22, size, true);
      lv.setUint16(26, nameBytes.length, true);
      lv.setUint16(28, 0, true);
      lh.set(nameBytes, 30);

      localParts.push(lh, dataBytes);

      // Central Directory Header (46 bytes + name)
      const ch = new Uint8Array(46 + nameBytes.length);
      const cv = new DataView(ch.buffer);
      cv.setUint32(0, 0x02014b50, true);
      cv.setUint16(4, 20, true);
      cv.setUint16(6, 20, true);
      cv.setUint16(8, 0x0800, true);
      cv.setUint16(10, 0, true);
      cv.setUint16(12, 0, true);
      cv.setUint16(14, 0x5421, true);
      cv.setUint32(16, crc, true);
      cv.setUint32(20, size, true);
      cv.setUint32(24, size, true);
      cv.setUint16(28, nameBytes.length, true);
      cv.setUint16(30, 0, true);
      cv.setUint16(32, 0, true);
      cv.setUint16(34, 0, true);
      cv.setUint16(36, 0, true);
      cv.setUint32(38, 0, true);
      cv.setUint32(42, offset, true);
      ch.set(nameBytes, 46);

      centralParts.push(ch);
      offset += lh.length + dataBytes.length;
    }

    let centralSize = 0;
    centralParts.forEach(function (p) { centralSize += p.length; });

    const eocd = new Uint8Array(22);
    const ev = new DataView(eocd.buffer);
    ev.setUint32(0, 0x06054b50, true);
    ev.setUint16(4, 0, true);
    ev.setUint16(6, 0, true);
    ev.setUint16(8, entries.length, true);
    ev.setUint16(10, entries.length, true);
    ev.setUint32(12, centralSize, true);
    ev.setUint32(16, offset, true);
    ev.setUint16(20, 0, true);

    const totalLen = offset + centralSize + 22;
    const out = new Uint8Array(totalLen);
    let pos = 0;
    localParts.forEach(function (p) { out.set(p, pos); pos += p.length; });
    centralParts.forEach(function (p) { out.set(p, pos); pos += p.length; });
    out.set(eocd, pos);
    return out;
  }

  // ---- OOXML Stylesheet ----
  function buildStylesXML() {
    return [
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
      '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">',
      '<numFmts count="2">',
      '  <numFmt numFmtId="164" formatCode="#,##0"/>',
      '  <numFmt numFmtId="165" formatCode="#,##0.###"/>',
      '</numFmts>',
      '<fonts count="5">',
      '  <font><sz val="10"/><color rgb="FF0F172A"/><name val="Calibri"/></font>',
      '  <font><b/><sz val="14"/><color rgb="FF0F172A"/><name val="Calibri"/></font>',
      '  <font><i/><sz val="10"/><color rgb="FF475569"/><name val="Calibri"/></font>',
      '  <font><b/><sz val="10"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font>',
      '  <font><b/><sz val="10"/><color rgb="FF0F172A"/><name val="Calibri"/></font>',
      '</fonts>',
      '<fills count="6">',
      '  <fill><patternFill patternType="none"/></fill>',
      '  <fill><patternFill patternType="gray125"/></fill>',
      '  <fill><patternFill patternType="solid"><fgColor rgb="FF1E3A5F"/></patternFill></fill>',
      '  <fill><patternFill patternType="solid"><fgColor rgb="FF2C5282"/></patternFill></fill>',
      '  <fill><patternFill patternType="solid"><fgColor rgb="FFE2E8F0"/></patternFill></fill>',
      '  <fill><patternFill patternType="solid"><fgColor rgb="FFF8FAFC"/></patternFill></fill>',
      '</fills>',
      '<borders count="3">',
      '  <border><left/><right/><top/><bottom/><diagonal/></border>',
      '  <border>',
      '    <left style="thin"><color rgb="FFCBD5E1"/></left>',
      '    <right style="thin"><color rgb="FFCBD5E1"/></right>',
      '    <top style="thin"><color rgb="FFCBD5E1"/></top>',
      '    <bottom style="thin"><color rgb="FFCBD5E1"/></bottom>',
      '    <diagonal/>',
      '  </border>',
      '  <border>',
      '    <left style="thin"><color rgb="FF94A3B8"/></left>',
      '    <right style="thin"><color rgb="FF94A3B8"/></right>',
      '    <top style="medium"><color rgb="FF1E3A5F"/></top>',
      '    <bottom style="double"><color rgb="FF1E3A5F"/></bottom>',
      '    <diagonal/>',
      '  </border>',
      '</borders>',
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>',
      '<cellXfs count="13">',
      // 0: default
      '  <xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>',
      // 1: title
      '  <xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>',
      // 2: subtitle
      '  <xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1" applyAlignment="1"><alignment horizontal="left" vertical="center"/></xf>',
      // 3: header tier 1
      '  <xf numFmtId="0" fontId="3" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>',
      // 4: header tier 2
      '  <xf numFmtId="0" fontId="3" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf>',
      // 5: body text left
      '  <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="left" vertical="center" wrapText="1"/></xf>',
      // 6: body text center
      '  <xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>',
      // 7: body qty
      '  <xf numFmtId="165" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>',
      // 8: body money
      '  <xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>',
      // 9: total label
      '  <xf numFmtId="0" fontId="4" fillId="4" borderId="2" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf>',
      // 10: total qty
      '  <xf numFmtId="165" fontId="4" fillId="4" borderId="2" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>',
      // 11: total money
      '  <xf numFmtId="164" fontId="4" fillId="4" borderId="2" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>',
      // 12: closing total highlight cell
      '  <xf numFmtId="164" fontId="4" fillId="5" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="right" vertical="center"/></xf>',
      '</cellXfs>',
      '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>',
      '</styleSheet>',
    ].join('\n');
  }

  function cellXML(ref, value, styleIdx, formula) {
    const s = styleIdx || 0;
    if (formula) {
      const vPart = typeof value === 'number' && isFinite(value) ? `<v>${value}</v>` : '';
      return `<c r="${ref}" s="${s}"><f>${escapeXML(formula)}</f>${vPart}</c>`;
    }
    if (typeof value === 'number' && isFinite(value)) {
      return `<c r="${ref}" s="${s}"><v>${value}</v></c>`;
    }
    return `<c r="${ref}" t="inlineStr" s="${s}"><is><t xml:space="preserve">${escapeXML(value)}</t></is></c>`;
  }

  function packageSingleSheetXlsx(sheetName, sheetXML) {
    const contentTypes = [
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">',
      '  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>',
      '  <Default Extension="xml" ContentType="application/xml"/>',
      '  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>',
      '  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>',
      '  <Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>',
      '</Types>',
    ].join('\n');

    const rootRels = [
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">',
      '  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>',
      '</Relationships>',
    ].join('\n');

    const workbookXML = [
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
      '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">',
      '  <sheets>',
      `    <sheet name="${escapeXML(sheetName.slice(0, 31))}" sheetId="1" r:id="rId1"/>`,
      '  </sheets>',
      '</workbook>',
    ].join('\n');

    const wbRels = [
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">',
      '  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>',
      '  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>',
      '</Relationships>',
    ].join('\n');

    return buildZip([
      { name: '[Content_Types].xml', content: contentTypes },
      { name: '_rels/.rels', content: rootRels },
      { name: 'xl/workbook.xml', content: workbookXML },
      { name: 'xl/_rels/workbook.xml.rels', content: wbRels },
      { name: 'xl/styles.xml', content: buildStylesXML() },
      { name: 'xl/worksheets/sheet1.xml', content: sheetXML },
    ]);
  }

  /**
   * Tạo bytes file .xlsx cho Báo cáo Tổng hợp Nhập - Xuất - Tồn với đúng tiêu đề 2 tầng (merged cells)
   */
  XlsxEngine.buildNXTWorkbookBytes = function (report, meta) {
    const m = meta || {};
    const rows = report.rows || [];
    const totals = report.totals || {};
    const colsWidth = [7, 16, 36, 10, 12, 15, 12, 15, 12, 15, 12, 15, 20];

    const colDefs = colsWidth.map(function (w, i) {
      return `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`;
    }).join('');

    const rowXmlList = [];

    // Row 1: Company
    rowXmlList.push(
      `<row r="1" ht="22" customHeight="1">${cellXML('A1', m.companyName || 'HỆ THỐNG QUẢN LÝ KHO', 2)}</row>`
    );
    // Row 2: Title
    rowXmlList.push(
      `<row r="2" ht="28" customHeight="1">${cellXML('A2', 'BÁO CÁO TỔNG HỢP NHẬP - XUẤT - TỒN KHO', 1)}</row>`
    );
    // Row 3: Filter info
    const periodText = `Kỳ báo cáo: Từ ${KhoUtils.formatDateVN(report.fromDate)} đến ${KhoUtils.formatDateVN(report.toDate)}  |  Kho: ${m.warehouseName || 'Tất cả các kho'}`;
    rowXmlList.push(
      `<row r="3" ht="20" customHeight="1">${cellXML('A3', periodText, 2)}</row>`
    );

    // Row 5: Header Tier 1
    const h1Cells = [
      cellXML('A5', 'STT', 3),
      cellXML('B5', 'Mã hàng', 3),
      cellXML('C5', 'Tên hàng', 3),
      cellXML('D5', 'ĐVT', 3),
      cellXML('E5', 'Tồn đầu', 3),
      cellXML('F5', '', 3),
      cellXML('G5', 'Nhập', 3),
      cellXML('H5', '', 3),
      cellXML('I5', 'Xuất', 3),
      cellXML('J5', '', 3),
      cellXML('K5', 'Tồn cuối', 3),
      cellXML('L5', '', 3),
      cellXML('M5', '', 3),
    ];
    rowXmlList.push(`<row r="5" ht="24" customHeight="1">${h1Cells.join('')}</row>`);

    // Row 6: Header Tier 2
    const h2Labels = [
      '', '', '', '',
      'SL', 'Đơn giá',
      'SL', 'Đơn giá',
      'SL', 'ĐG',
      'SL', 'ĐG', 'Thành tiền tồn cuối',
    ];
    const h2Cells = h2Labels.map(function (lbl, idx) {
      return cellXML(colIndexToLetter(idx) + '6', lbl, idx < 4 ? 3 : 4);
    });
    rowXmlList.push(`<row r="6" ht="24" customHeight="1">${h2Cells.join('')}</row>`);

    // Data rows starting at row 7
    const startDataRow = 7;
    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const rn = startDataRow + i;
      const c = [
        cellXML('A' + rn, i + 1, 6),
        cellXML('B' + rn, r.product.sku, 5),
        cellXML('C' + rn, r.product.name, 5),
        cellXML('D' + rn, r.product.unit, 6),
        cellXML('E' + rn, r.openQty, 7),
        cellXML('F' + rn, r.openPrice, 8),
        cellXML('G' + rn, r.inQty, 7),
        cellXML('H' + rn, r.inPrice, 8),
        cellXML('I' + rn, r.outQty, 7),
        cellXML('J' + rn, r.outPrice, 8),
        cellXML('K' + rn, r.closeQty, 7, `E${rn}+G${rn}-I${rn}`),
        cellXML('L' + rn, r.closePrice, 8),
        cellXML('M' + rn, r.closeValue, 12),
      ];
      rowXmlList.push(`<row r="${rn}" ht="21" customHeight="1">${c.join('')}</row>`);
    }

    // Total Row
    const endDataRow = startDataRow + rows.length - 1;
    const totRn = startDataRow + rows.length;
    const sumFormula = function (col) {
      return rows.length > 0 ? `SUM(${col}${startDataRow}:${col}${endDataRow})` : undefined;
    };
    const totCells = [
      cellXML('A' + totRn, '', 9),
      cellXML('B' + totRn, 'TỔNG CỘNG', 9),
      cellXML('C' + totRn, `${rows.length} mặt hàng`, 9),
      cellXML('D' + totRn, '', 9),
      cellXML('E' + totRn, totals.openQty || 0, 10, sumFormula('E')),
      cellXML('F' + totRn, '—', 9),
      cellXML('G' + totRn, totals.inQty || 0, 10, sumFormula('G')),
      cellXML('H' + totRn, '—', 9),
      cellXML('I' + totRn, totals.outQty || 0, 10, sumFormula('I')),
      cellXML('J' + totRn, '—', 9),
      cellXML('K' + totRn, totals.closeQty || 0, 10, sumFormula('K')),
      cellXML('L' + totRn, '—', 9),
      cellXML('M' + totRn, totals.closeValue || 0, 11, sumFormula('M')),
    ];
    rowXmlList.push(`<row r="${totRn}" ht="24" customHeight="1">${totCells.join('')}</row>`);

    const merges = [
      'A1:M1', 'A2:M2', 'A3:M3',
      'A5:A6', 'B5:B6', 'C5:C6', 'D5:D6',
      'E5:F5', 'G5:H5', 'I5:J5', 'K5:M5',
      `A${totRn}:B${totRn}`,
    ];
    // Fix: A..B merge for Total label => keep A empty and put TỔNG CỘNG in A if merged A:B!
    // Wait: in Excel, merged range displays top-left cell! Let's merge B:C or put TỔNG CỘNG in A!
    // Let's check: putting TỔNG CỘNG in A and merging A..D for total label is super clean!
    rowXmlList.pop();
    const cleanTotCells = [
      cellXML('A' + totRn, `TỔNG CỘNG (${rows.length} mã hàng)`, 9),
      cellXML('B' + totRn, '', 9),
      cellXML('C' + totRn, '', 9),
      cellXML('D' + totRn, '', 9),
      cellXML('E' + totRn, totals.openQty || 0, 10, sumFormula('E')),
      cellXML('F' + totRn, '—', 9),
      cellXML('G' + totRn, totals.inQty || 0, 10, sumFormula('G')),
      cellXML('H' + totRn, '—', 9),
      cellXML('I' + totRn, totals.outQty || 0, 10, sumFormula('I')),
      cellXML('J' + totRn, '—', 9),
      cellXML('K' + totRn, totals.closeQty || 0, 10, sumFormula('K')),
      cellXML('L' + totRn, '—', 9),
      cellXML('M' + totRn, totals.closeValue || 0, 11, sumFormula('M')),
    ];
    rowXmlList.push(`<row r="${totRn}" ht="24" customHeight="1">${cleanTotCells.join('')}</row>`);
    merges[merges.length - 1] = `A${totRn}:D${totRn}`;

    const mergeXml = merges.map(function (ref) { return `<mergeCell ref="${ref}"/>`; }).join('');

    const sheetXML = [
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">',
      '  <sheetViews><sheetView workbookViewId="0"><pane ySplit="6" topLeftCell="A7" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>',
      `  <cols>${colDefs}</cols>`,
      `  <sheetData>${rowXmlList.join('')}</sheetData>`,
      `  <mergeCells count="${merges.length}">${mergeXml}</mergeCells>`,
      '  <pageSetup orientation="landscape" paperSize="9"/>',
      '</worksheet>',
    ].join('\n');

    return packageSingleSheetXlsx('Tong_Hop_NXT', sheetXML);
  };

  XlsxEngine.exportNXTToXlsx = function (report, meta) {
    const bytes = XlsxEngine.buildNXTWorkbookBytes(report, meta);
    const blob = new Blob([bytes], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    const fname = `Bao_Cao_NXT_${KhoUtils.compactDate(report.fromDate)}_${KhoUtils.compactDate(report.toDate)}.xlsx`;
    KhoUtils.downloadBlob(blob, fname);
  };

  /**
   * Xuất file Excel (.xlsx) mẫu để nhập nhanh Danh mục Hàng hóa & Tồn đầu kỳ
   */
  XlsxEngine.buildImportTemplateBytes = function (warehouses) {
    const firstWhCode = (warehouses && warehouses[0] && warehouses[0].code) || 'KHO-TONG';
    const headers = [
      'Mã hàng',
      'Tên hàng',
      'ĐVT',
      'Mức tồn tối thiểu',
      'Kho mặc định',
      'Kệ hàng',
      'Hộp/Ngăn',
      'Mô tả vị trí',
      'Giá nhập tham khảo',
      'SL tồn đầu kỳ',
      'Đơn giá tồn đầu kỳ',
    ];
    const sampleRows = [
      ['VT-BULONG-09', 'Bu lông inox M10x40 (Hộp 100 con)', 'Hộp', 3, firstWhCode, 'Kệ A2', 'Hộp 08', 'Tầng 1', 85000, 12, 85000],
      ['VT-BOMB-10', 'Phớt bơm nước công nghiệp 35mm', 'Bộ', 3, firstWhCode, 'Kệ B1', 'Ngăn 03', '', 210000, 3, 210000],
    ];
    const widths = [16, 36, 10, 18, 16, 12, 12, 24, 18, 15, 18];
    const colDefs = widths.map(function (w, i) {
      return `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`;
    }).join('');

    const hCells = headers.map(function (h, i) {
      return cellXML(colIndexToLetter(i) + '1', h, 3);
    }).join('');
    const rowXmls = [`<row r="1" ht="26" customHeight="1">${hCells}</row>`];

    sampleRows.forEach(function (arr, rIdx) {
      const rn = rIdx + 2;
      const cells = arr.map(function (val, cIdx) {
        const isNum = typeof val === 'number';
        const style = isNum ? (cIdx === 3 || cIdx === 9 ? 7 : 8) : 5;
        return cellXML(colIndexToLetter(cIdx) + rn, val, style);
      }).join('');
      rowXmls.push(`<row r="${rn}" ht="21" customHeight="1">${cells}</row>`);
    });

    const sheetXML = [
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>',
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">',
      `  <cols>${colDefs}</cols>`,
      `  <sheetData>${rowXmls.join('')}</sheetData>`,
      '</worksheet>',
    ].join('\n');

    return packageSingleSheetXlsx('Mau_Import_Hang_Hoa', sheetXML);
  };

  XlsxEngine.downloadImportTemplate = function (warehouses) {
    const bytes = XlsxEngine.buildImportTemplateBytes(warehouses);
    const blob = new Blob([bytes], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    });
    KhoUtils.downloadBlob(blob, 'Mau_Nhap_Hang_Hoa_Ton_Dau_Ky.xlsx');
  };

  // ---- ZIP Reader (hỗ trợ cả Method 0 STORED & Method 8 DEFLATE) ----
  async function inflateRaw(compressedBytes) {
    if (typeof DecompressionStream === 'undefined') {
      throw new Error('Trình duyệt không hỗ trợ DecompressionStream để giải nén .xlsx. Vui lòng thử trình duyệt mới hơn hoặc nhập qua file .csv.');
    }
    const ds = new DecompressionStream('deflate-raw');
    const writer = ds.writable.getWriter();
    writer.write(compressedBytes);
    writer.close();
    const chunks = [];
    const reader = ds.readable.getReader();
    while (true) {
      const res = await reader.read();
      if (res.done) break;
      chunks.push(res.value);
    }
    let total = 0;
    chunks.forEach(function (c) { total += c.length; });
    const out = new Uint8Array(total);
    let offset = 0;
    chunks.forEach(function (c) { out.set(c, offset); offset += c.length; });
    return out;
  }

  async function readZipEntries(arrayBuffer) {
    const bytes = new Uint8Array(arrayBuffer);
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);

    // Tìm End of Central Directory (EOCD: 0x06054b50) từ cuối buffer
    let eocdOffset = -1;
    const minOff = Math.max(0, bytes.length - 65557);
    for (let i = bytes.length - 22; i >= minOff; i--) {
      if (
        bytes[i] === 0x50 &&
        bytes[i + 1] === 0x4b &&
        bytes[i + 2] === 0x05 &&
        bytes[i + 3] === 0x06
      ) {
        eocdOffset = i;
        break;
      }
    }
    if (eocdOffset === -1) {
      throw new Error('File không phải định dạng .xlsx hợp lệ (không tìm thấy cấu trúc ZIP).');
    }

    const totalEntries = view.getUint16(eocdOffset + 10, true);
    const cdOffset = view.getUint32(eocdOffset + 16, true);

    const files = {};
    let ptr = cdOffset;
    for (let idx = 0; idx < totalEntries; idx++) {
      const sig = view.getUint32(ptr, true);
      if (sig !== 0x02014b50) break;
      const method = view.getUint16(ptr + 10, true);
      const compSize = view.getUint32(ptr + 20, true);
      const nameLen = view.getUint16(ptr + 28, true);
      const extraLen = view.getUint16(ptr + 30, true);
      const commentLen = view.getUint16(ptr + 32, true);
      const localOffset = view.getUint32(ptr + 42, true);
      const name = decodeUTF8(bytes.subarray(ptr + 46, ptr + 46 + nameLen));
      ptr += 46 + nameLen + extraLen + commentLen;

      if (name.endsWith('/')) continue;

      const lSig = view.getUint32(localOffset, true);
      if (lSig !== 0x04034b50) continue;
      const lNameLen = view.getUint16(localOffset + 26, true);
      const lExtraLen = view.getUint16(localOffset + 28, true);
      const dataStart = localOffset + 30 + lNameLen + lExtraLen;
      const payload = bytes.subarray(dataStart, dataStart + compSize);

      if (method === 0) {
        files[name] = payload;
      } else if (method === 8) {
        files[name] = await inflateRaw(payload);
      }
    }
    return files;
  }

  function parseAttr(attrStr, attrName) {
    const re = new RegExp(`(?:^|\\s)${attrName}\\s*=\\s*["']([^"']*)["']`);
    const m = re.exec(attrStr || '');
    return m ? unescapeXML(m[1]) : '';
  }

  function extractTextNodes(xmlFragment) {
    const tRe = /<t\b(?:[^>"']|"[^"]*"|'[^']*')*(?:\/>|>([\s\S]*?)<\/t>)/g;
    let tm;
    let combined = '';
    while ((tm = tRe.exec(xmlFragment)) !== null) {
      if (tm[1] !== undefined) combined += unescapeXML(tm[1]);
    }
    return combined;
  }

  function parseSharedStrings(xmlText) {
    if (!xmlText) return [];
    const strings = [];
    const siRe = /<si(?:\s[^>]*)?>([\s\S]*?)<\/si>/g;
    let m;
    while ((m = siRe.exec(xmlText)) !== null) {
      strings.push(extractTextNodes(m[1]));
    }
    return strings;
  }

  function parseSheetRows(sheetXml, sharedStrings) {
    const rows = [];
    const rowRe = /<row(?:\s[^>]*)?>([\s\S]*?)<\/row>/g;
    let rm;
    while ((rm = rowRe.exec(sheetXml)) !== null) {
      const rowBody = rm[1];
      const rowArr = [];
      const cellRe = /<c\b((?:[^>"']|"[^"]*"|'[^']*')*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
      let cm;
      let fallbackCol = 0;
      while ((cm = cellRe.exec(rowBody)) !== null) {
        const attrs = cm[1] || '';
        const body = cm[2] || '';
        const ref = parseAttr(attrs, 'r');
        const colMatch = /^([A-Za-z]+)\d+$/.exec(ref);
        const colIdx = colMatch ? colLetterToIndex(colMatch[1]) : fallbackCol;
        fallbackCol = colIdx + 1;

        const cellType = parseAttr(attrs, 't');
        let value = '';
        if (cellType === 'inlineStr') {
          value = extractTextNodes(body);
        } else {
          const vm = /<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/.exec(body);
          const rawV = vm ? unescapeXML(vm[1]) : '';
          if (cellType === 's') {
            const idx = parseInt(rawV, 10);
            value = !isNaN(idx) && sharedStrings[idx] !== undefined ? sharedStrings[idx] : '';
          } else if (cellType === 'str' || cellType === 'e') {
            value = rawV;
          } else if (cellType === 'b') {
            value = rawV === '1' ? 'TRUE' : 'FALSE';
          } else {
            value = rawV;
          }
        }
        while (rowArr.length <= colIdx) rowArr.push('');
        rowArr[colIdx] = String(value).trim();
      }
      if (rowArr.some(function (v) { return v !== ''; })) {
        rows.push(rowArr);
      }
    }
    return rows;
  }

  /**
   * Đọc file .xlsx (hoặc .csv) thành mảng 2 chiều các hàng
   */
  XlsxEngine.readSpreadsheetFile = async function (file) {
    const name = (file && file.name ? file.name : '').toLowerCase();
    if (name.endsWith('.csv') || name.endsWith('.txt')) {
      const text = await file.text();
      return KhoUtils.parseCSV(text);
    }
    const buf = await file.arrayBuffer();
    return XlsxEngine.parseXlsxBuffer(buf);
  };

  XlsxEngine.parseXlsxBuffer = async function (arrayBuffer) {
    const files = await readZipEntries(arrayBuffer);

    // Xác định sheet đầu tiên qua workbook.xml & workbook.xml.rels
    let sheetPath = 'xl/worksheets/sheet1.xml';
    if (files['xl/workbook.xml'] && files['xl/_rels/workbook.xml.rels']) {
      const wbXml = decodeUTF8(files['xl/workbook.xml']);
      const relsXml = decodeUTF8(files['xl/_rels/workbook.xml.rels']);
      const sheetMatch = /<sheet\b([^>]*?)\/?>/.exec(wbXml);
      if (sheetMatch) {
        const rid = parseAttr(sheetMatch[1], 'r:id');
        if (rid) {
          const relRe = /<Relationship\b([^>]*?)\/?>/g;
          let relM;
          while ((relM = relRe.exec(relsXml)) !== null) {
            if (parseAttr(relM[1], 'Id') === rid) {
              let target = parseAttr(relM[1], 'Target').replace(/^\/+/, '');
              if (!target.startsWith('xl/')) target = 'xl/' + target;
              if (files[target]) sheetPath = target;
              break;
            }
          }
        }
      }
    }

    if (!files[sheetPath]) {
      const fallback = Object.keys(files).find(function (k) {
        return /^xl\/worksheets\/sheet\d+\.xml$/i.test(k);
      });
      if (!fallback) throw new Error('Không tìm thấy trang tính dữ liệu trong file .xlsx.');
      sheetPath = fallback;
    }

    const sharedStrings = files['xl/sharedStrings.xml']
      ? parseSharedStrings(decodeUTF8(files['xl/sharedStrings.xml']))
      : [];
    const sheetXml = decodeUTF8(files[sheetPath]);
    return parseSheetRows(sheetXml, sharedStrings);
  };

  /**
   * Chuẩn hóa dữ liệu bảng từ Excel import Danh mục hàng hóa & tồn đầu kỳ
   */
  XlsxEngine.mapProductImportRows = function (rawRows, existingProducts, warehouses) {
    if (!rawRows || rawRows.length < 2) {
      throw new Error('File không có dữ liệu (cần ít nhất 1 dòng tiêu đề và 1 dòng hàng hóa).');
    }
    const headers = rawRows[0].map(function (h) { return KhoUtils.normalizeText(h); });
    function findCol(keywords) {
      for (let i = 0; i < headers.length; i++) {
        for (let k = 0; k < keywords.length; k++) {
          if (headers[i].includes(keywords[k])) return i;
        }
      }
      return -1;
    }

    const idxSku = findCol(['ma hang', 'sku', 'mahang', 'ma vat tu', 'ma sp']);
    const idxName = findCol(['ten hang', 'ten vat tu', 'ten sp', 'ten']);
    const idxUnit = findCol(['dvt', 'don vi tinh', 'don vi']);
    const idxMin = findCol(['toi thieu', 'min', 'muc ton']);
    const idxWh = findCol(['kho mac dinh', 'kho']);
    const idxShelf = findCol(['ke hang', 'ke']);
    const idxBox = findCol(['hop/ngan', 'hop', 'ngan']);
    const idxLocNote = findCol(['mo ta vi tri', 'vi tri']);
    const idxPrice = findCol(['gia nhap', 'gia tham khao', 'don gia nhap']);
    const idxOpenQty = findCol(['sl ton dau', 'ton dau ky', 'so luong ton dau', 'ton dau']);
    const idxOpenPrice = findCol(['don gia ton dau', 'gia ton dau']);

    if (idxSku === -1 || idxName === -1) {
      throw new Error('Không tìm thấy cột bắt buộc "Mã hàng" và "Tên hàng" ở dòng đầu tiên.');
    }

    const existingSkuMap = {};
    (existingProducts || []).forEach(function (p) {
      existingSkuMap[String(p.sku || '').trim().toUpperCase()] = p;
    });

    const whLookup = {};
    (warehouses || []).forEach(function (w) {
      whLookup[KhoUtils.normalizeText(w.code)] = w;
      whLookup[KhoUtils.normalizeText(w.name)] = w;
    });
    const defaultWh = (warehouses && warehouses[0]) || null;

    const seenInFile = {};
    const parsed = [];

    for (let r = 1; r < rawRows.length; r++) {
      const row = rawRows[r];
      const sku = String(row[idxSku] || '').trim();
      const name = String(row[idxName] || '').trim();
      if (!sku && !name) continue;

      const skuKey = sku.toUpperCase();
      const unit = idxUnit >= 0 && row[idxUnit] ? String(row[idxUnit]).trim() : 'Cái';
      const minStock = idxMin >= 0 && row[idxMin] !== '' ? Math.max(0, KhoUtils.parseNumber(row[idxMin], 3)) : 3;
      const th = (typeof KhoEngine !== 'undefined' && KhoEngine.defaultThresholdsForMin)
        ? KhoEngine.defaultThresholdsForMin(minStock)
        : {
            minStock: minStock,
            warningStock: minStock <= 3 ? Math.max(0, minStock - 1) : Math.max(2, Math.floor(minStock * 0.4)),
            criticalStock: minStock <= 3 ? Math.max(0, minStock - 2) : Math.max(1, Math.floor(minStock * 0.2)),
          };
      const whRaw = idxWh >= 0 ? KhoUtils.normalizeText(row[idxWh]) : '';
      const matchedWh = (whRaw && whLookup[whRaw]) || defaultWh;
      const shelf = idxShelf >= 0 ? String(row[idxShelf] || '').trim() : '';
      const box = idxBox >= 0 ? String(row[idxBox] || '').trim() : '';
      const locNote = idxLocNote >= 0 ? String(row[idxLocNote] || '').trim() : '';
      const refPrice = idxPrice >= 0 ? Math.max(0, Math.round(KhoUtils.parseNumber(row[idxPrice], 0))) : 0;
      const openQty = idxOpenQty >= 0 ? Math.max(0, KhoUtils.parseNumber(row[idxOpenQty], 0)) : 0;
      const openPrice = idxOpenPrice >= 0 && row[idxOpenPrice] !== ''
        ? Math.max(0, Math.round(KhoUtils.parseNumber(row[idxOpenPrice], refPrice)))
        : refPrice;

      const errors = [];
      if (!sku) errors.push('Thiếu Mã hàng');
      if (!name) errors.push('Thiếu Tên hàng');
      if (skuKey && seenInFile[skuKey]) errors.push('Trùng Mã hàng trong file');
      if (skuKey) seenInFile[skuKey] = true;

      const existing = existingSkuMap[skuKey] || null;
      parsed.push({
        rowNum: r + 1,
        sku: sku,
        name: name,
        unit: unit,
        minStock: th.minStock,
        warningStock: th.warningStock,
        criticalStock: th.criticalStock,
        defaultWarehouseId: matchedWh ? matchedWh.id : '',
        warehouseName: matchedWh ? matchedWh.name : '—',
        locationShelf: shelf,
        locationBox: box,
        locationNote: locNote,
        refImportPrice: refPrice,
        openQty: openQty,
        openPrice: openPrice,
        existsInCatalog: !!existing,
        existingId: existing ? existing.id : null,
        errors: errors,
      });
    }

    return parsed;
  };

  global.KhoXlsx = XlsxEngine;
})(typeof window !== 'undefined' ? window : globalThis);
