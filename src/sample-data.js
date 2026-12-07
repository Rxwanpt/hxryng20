/**
 * Dữ liệu mẫu khởi tạo lần đầu (ngưỡng tồn tối thiểu mặc định = 3):
 * - 3 kho độc lập
 * - 8 mặt hàng với vị trí Kệ - Hộp và các trạng thái tồn: >=3 An toàn, =2 Sắp hết, <=1 Cần nhập
 * - Chuỗi phiếu mẫu tháng trước & tháng hiện tại để kiểm chứng N-X-T & BQGQ
 */
(function (global) {
  'use strict';

  function createSampleData() {
    const today = KhoUtils.todayISO();
    const todayDate = new Date(today + 'T00:00:00');
    const curYear = todayDate.getFullYear();
    const curMonth = todayDate.getMonth();

    function fmtYMD(y, m0, d) {
      const dt = new Date(y, m0, d);
      const yy = dt.getFullYear();
      const mm = String(dt.getMonth() + 1).padStart(2, '0');
      const dd = String(dt.getDate()).padStart(2, '0');
      return `${yy}-${mm}-${dd}`;
    }

    const prevDate1 = fmtYMD(curYear, curMonth - 1, 22);
    const prevDate2 = fmtYMD(curYear, curMonth - 1, 26);
    const todayDay = todayDate.getDate();
    const curDate1 = fmtYMD(curYear, curMonth, Math.min(todayDay, 2));
    const curDate2 = fmtYMD(curYear, curMonth, Math.min(todayDay, 4));
    const curDate3 = fmtYMD(curYear, curMonth, Math.min(todayDay, 5));
    const curDate4 = today;

    const warehouses = [
      { id: 'wh_tong', code: 'KHO-TONG', name: 'Kho Hàng Tổng', address: 'Khu A', manager: 'Nguyễn Văn An', note: '', active: true },
      { id: 'wh_dau', code: 'KHO-DAU', name: 'Kho Dầu Nhớt', address: 'Khu B', manager: 'Trần Minh Hải', note: '', active: true },
      { id: 'wh_vattu', code: 'KHO-VT', name: 'Kho Vật Tư', address: 'Khu C', manager: 'Lê Thị Thu Hà', note: '', active: true },
    ];

    const partners = [
      { id: 'pt_ncc1', code: 'NCC-01', name: 'Công ty CP Phụ Tùng Cơ Khí Việt', type: 'SUPPLIER', phone: '028 3811 2233', departmentOrAddress: 'KCN Tân Bình, TP. HCM', contactPerson: 'Anh Tuấn', note: '' },
      { id: 'pt_ncc2', code: 'NCC-02', name: 'Nhà phân phối Dầu Nhờn Miền Nam', type: 'SUPPLIER', phone: '028 3944 5566', departmentOrAddress: 'Quận 7, TP. HCM', contactPerson: 'Chị Hương', note: '' },
      { id: 'pt_ncc3', code: 'NCC-03', name: 'Công ty TNHH Bảo Hộ An Toàn Lao Động', type: 'SUPPLIER', phone: '0909 456 789', departmentOrAddress: 'Biên Hòa, Đồng Nai', contactPerson: 'Anh Dũng', note: '' },
      { id: 'pt_rec1', code: 'BP-BT', name: 'Phân xưởng Bảo trì Cơ điện', type: 'RECEIVER', phone: '102', departmentOrAddress: 'Xưởng Cơ điện', contactPerson: 'Nguyễn Hoàng Nam', note: '' },
      { id: 'pt_rec2', code: 'BP-VH', name: 'Đội Vận hành Xe nâng', type: 'RECEIVER', phone: '205', departmentOrAddress: 'Bãi xe nâng', contactPerson: 'Phạm Quốc Bảo', note: '' },
      { id: 'pt_rec3', code: 'KH-LE', name: 'Khách hàng bán lẻ', type: 'RECEIVER', phone: '0918 222 333', departmentOrAddress: 'Tại kho', contactPerson: 'Trần Văn Khoa', note: '' },
    ];

    const products = [
      { id: 'pr_loc01', sku: 'VT-LOC-01', name: 'Lọc dầu động cơ Diesel Fleetguard LF9009', unit: 'Cái', minStock: 3, warningStock: 2, criticalStock: 1, defaultWarehouseId: 'wh_tong', locationShelf: 'Kệ A1', locationBox: 'Hộp B2', locationNote: 'Tầng 2', refImportPrice: 280000, note: '' },
      { id: 'pr_dau02', sku: 'VT-DAU-02', name: 'Dầu thủy lực Castrol Hyspin AWS 68', unit: 'Lít', minStock: 3, warningStock: 2, criticalStock: 1, defaultWarehouseId: 'wh_dau', locationShelf: 'Kệ D1', locationBox: 'Thùng 01', locationNote: '', refImportPrice: 95000, note: '' },
      { id: 'pr_bugi03', sku: 'VT-BUGI-03', name: 'Bugi đánh lửa NGK Iridium IX', unit: 'Cái', minStock: 3, warningStock: 2, criticalStock: 1, defaultWarehouseId: 'wh_vattu', locationShelf: 'Kệ B2', locationBox: 'Ngăn 05', locationNote: '', refImportPrice: 165000, note: '' },
      { id: 'pr_day04', sku: 'VT-DAY-04', name: 'Dây curoa công nghiệp Bando B-52', unit: 'Sợi', minStock: 3, warningStock: 2, criticalStock: 1, defaultWarehouseId: 'wh_tong', locationShelf: 'Kệ A3', locationBox: 'Móc 04', locationNote: '', refImportPrice: 120000, note: '' },
      { id: 'pr_mo05', sku: 'VT-MO-05', name: 'Mỡ bò chịu nhiệt SKF LGMT 2/1', unit: 'Hộp', minStock: 3, warningStock: 2, criticalStock: 1, defaultWarehouseId: 'wh_dau', locationShelf: 'Kệ D2', locationBox: 'Hộp A1', locationNote: '', refImportPrice: 310000, note: '' },
      { id: 'pr_gang06', sku: 'VT-GANG-06', name: 'Găng tay bảo hộ phủ PU chống trượt', unit: 'Đôi', minStock: 3, warningStock: 2, criticalStock: 1, defaultWarehouseId: 'wh_vattu', locationShelf: 'Kệ C1', locationBox: 'Thùng 03', locationNote: '', refImportPrice: 18000, note: '' },
      { id: 'pr_bi07', sku: 'VT-BI-07', name: 'Vòng bi bạc đạn SKF 6205-2RSH', unit: 'Vòng', minStock: 3, warningStock: 2, criticalStock: 1, defaultWarehouseId: 'wh_tong', locationShelf: 'Kệ B1', locationBox: 'Hộp C4', locationNote: '', refImportPrice: 145000, note: '' },
      { id: 'pr_nhot08', sku: 'VT-NHOT-08', name: 'Nhớt hộp số Shell Spirax S4 ATF (Can 4L)', unit: 'Can', minStock: 3, warningStock: 2, criticalStock: 1, defaultWarehouseId: 'wh_dau', locationShelf: 'Kệ D1', locationBox: 'Ngăn 02', locationNote: '', refImportPrice: 460000, note: '' },
    ];

    const c1 = KhoUtils.compactDate(prevDate1);
    const c2 = KhoUtils.compactDate(prevDate2);
    const d1 = KhoUtils.compactDate(curDate1);
    const d2 = KhoUtils.compactDate(curDate2);
    const d3 = KhoUtils.compactDate(curDate3);
    const d4 = KhoUtils.compactDate(curDate4);

    const documents = [
      {
        id: 'doc_pn_prev1',
        type: 'PN',
        docNo: `PN-${c1}-001`,
        docDate: prevDate1,
        supplierId: 'pt_ncc1',
        warehouseId: 'wh_tong',
        status: 'APPROVED',
        note: 'Nhập đầu kỳ phụ tùng',
        createdBy: 'Nguyễn Văn An (Thủ kho)',
        createdAt: prevDate1 + 'T08:15:00.000Z',
        approvedAt: prevDate1 + 'T08:20:00.000Z',
        lines: [
          { id: 'ln_1', productId: 'pr_loc01', qty: 10, unitPrice: 270000, total: 2700000, note: '', warehouseId: 'wh_tong', locationText: 'Kệ A1 - Hộp B2' },
          { id: 'ln_2', productId: 'pr_day04', qty: 4, unitPrice: 120000, total: 480000, note: '', warehouseId: 'wh_tong', locationText: 'Kệ A3 - Móc 04' },
          { id: 'ln_3', productId: 'pr_bi07', qty: 6, unitPrice: 140000, total: 840000, note: '', warehouseId: 'wh_tong', locationText: 'Kệ B1 - Hộp C4' },
          { id: 'ln_4', productId: 'pr_bugi03', qty: 5, unitPrice: 160000, total: 800000, note: '', warehouseId: 'wh_vattu', locationText: 'Kệ B2 - Ngăn 05' },
          { id: 'ln_5', productId: 'pr_gang06', qty: 25, unitPrice: 18000, total: 450000, note: '', warehouseId: 'wh_vattu', locationText: 'Kệ C1 - Thùng 03' },
        ],
      },
      {
        id: 'doc_pn_prev2',
        type: 'PN',
        docNo: `PN-${c1}-002`,
        docDate: prevDate1,
        supplierId: 'pt_ncc2',
        warehouseId: 'wh_dau',
        status: 'APPROVED',
        note: 'Nhập đầu kỳ dầu nhớt',
        createdBy: 'Trần Minh Hải',
        createdAt: prevDate1 + 'T09:00:00.000Z',
        approvedAt: prevDate1 + 'T09:10:00.000Z',
        lines: [
          { id: 'ln_6', productId: 'pr_dau02', qty: 20, unitPrice: 90000, total: 1800000, note: '', warehouseId: 'wh_dau', locationText: 'Kệ D1 - Thùng 01' },
          { id: 'ln_7', productId: 'pr_mo05', qty: 4, unitPrice: 300000, total: 1200000, note: '', warehouseId: 'wh_dau', locationText: 'Kệ D2 - Hộp A1' },
          { id: 'ln_8', productId: 'pr_nhot08', qty: 10, unitPrice: 450000, total: 4500000, note: '', warehouseId: 'wh_dau', locationText: 'Kệ D1 - Ngăn 02' },
        ],
      },
      {
        id: 'doc_px_prev1',
        type: 'PX',
        docNo: `PX-${c2}-001`,
        docDate: prevDate2,
        warehouseId: 'wh_dau',
        receiverId: 'pt_rec2',
        reason: 'Dùng nội bộ',
        status: 'APPROVED',
        note: 'Xuất bảo dưỡng xe nâng',
        createdBy: 'Trần Minh Hải',
        createdAt: prevDate2 + 'T14:00:00.000Z',
        approvedAt: prevDate2 + 'T14:15:00.000Z',
        lines: [
          { id: 'ln_9', productId: 'pr_dau02', qty: 12, unitPrice: 90000, costBasisPrice: 90000, manualPrice: false, total: 1080000, note: '' },
          { id: 'ln_10', productId: 'pr_nhot08', qty: 3, unitPrice: 450000, costBasisPrice: 450000, manualPrice: false, total: 1350000, note: '' },
        ],
      },
      {
        id: 'doc_pn_cur1',
        type: 'PN',
        docNo: `PN-${d1}-001`,
        docDate: curDate1,
        supplierId: 'pt_ncc1',
        warehouseId: 'wh_tong',
        status: 'APPROVED',
        note: 'Nhập bổ sung lọc dầu & mỡ',
        createdBy: 'Nguyễn Văn An (Thủ kho)',
        createdAt: curDate1 + 'T08:30:00.000Z',
        approvedAt: curDate1 + 'T08:40:00.000Z',
        lines: [
          { id: 'ln_11', productId: 'pr_loc01', qty: 5, unitPrice: 300000, total: 1500000, note: '', warehouseId: 'wh_tong', locationText: 'Kệ A1 - Hộp B2' },
          { id: 'ln_12', productId: 'pr_mo05', qty: 4, unitPrice: 320000, total: 1280000, note: '', warehouseId: 'wh_dau', locationText: 'Kệ D2 - Hộp A1' },
        ],
      },
      {
        id: 'doc_ck_cur1',
        type: 'CK',
        docNo: `CK-${d2}-001`,
        docDate: curDate2,
        fromWarehouseId: 'wh_tong',
        toWarehouseId: 'wh_vattu',
        status: 'APPROVED',
        note: 'Điều chuyển về Kho Vật Tư',
        createdBy: 'Nguyễn Văn An (Thủ kho)',
        createdAt: curDate2 + 'T10:00:00.000Z',
        approvedAt: curDate2 + 'T10:05:00.000Z',
        lines: [
          { id: 'ln_13', productId: 'pr_bi07', qty: 2, unitPrice: 140000, total: 280000, toLocationText: 'Kệ B1 - Hộp C4', note: '' },
        ],
      },
      {
        id: 'doc_px_cur1',
        type: 'PX',
        docNo: `PX-${d3}-001`,
        docDate: curDate3,
        warehouseId: 'wh_tong',
        receiverId: 'pt_rec1',
        reason: 'Dùng nội bộ',
        status: 'APPROVED',
        note: 'Xuất bảo trì dây chuyền',
        createdBy: 'Nguyễn Văn An (Thủ kho)',
        createdAt: curDate3 + 'T13:30:00.000Z',
        approvedAt: curDate3 + 'T13:35:00.000Z',
        lines: [
          { id: 'ln_14', productId: 'pr_loc01', qty: 3, unitPrice: 280000, costBasisPrice: 280000, manualPrice: false, total: 840000, note: '' },
          { id: 'ln_15', productId: 'pr_day04', qty: 4, unitPrice: 120000, costBasisPrice: 120000, manualPrice: false, total: 480000, note: '' },
          { id: 'ln_16', productId: 'pr_bi07', qty: 4, unitPrice: 140000, costBasisPrice: 140000, manualPrice: false, total: 560000, note: '' },
        ],
      },
      {
        id: 'doc_px_cur2',
        type: 'PX',
        docNo: `PX-${d3}-002`,
        docDate: curDate3,
        warehouseId: 'wh_vattu',
        receiverId: 'pt_rec1',
        reason: 'Dùng nội bộ',
        status: 'APPROVED',
        note: 'Xuất vật tư tổ bảo trì',
        createdBy: 'Lê Thị Thu Hà',
        createdAt: curDate3 + 'T15:00:00.000Z',
        approvedAt: curDate3 + 'T15:05:00.000Z',
        lines: [
          { id: 'ln_17', productId: 'pr_bugi03', qty: 4, unitPrice: 160000, costBasisPrice: 160000, manualPrice: false, total: 640000, note: '' },
          { id: 'ln_18', productId: 'pr_gang06', qty: 10, unitPrice: 18000, costBasisPrice: 18000, manualPrice: false, total: 180000, note: '' },
        ],
      },
      {
        id: 'doc_px_cur3',
        type: 'PX',
        docNo: `PX-${d3}-003`,
        docDate: curDate3,
        warehouseId: 'wh_dau',
        receiverId: 'pt_rec2',
        reason: 'Dùng nội bộ',
        status: 'APPROVED',
        note: 'Xuất dầu thủy lực & mỡ',
        createdBy: 'Trần Minh Hải',
        createdAt: curDate3 + 'T16:10:00.000Z',
        approvedAt: curDate3 + 'T16:15:00.000Z',
        lines: [
          { id: 'ln_19', productId: 'pr_dau02', qty: 6, unitPrice: 90000, costBasisPrice: 90000, manualPrice: false, total: 540000, note: '' },
          { id: 'ln_20', productId: 'pr_mo05', qty: 5, unitPrice: 310000, costBasisPrice: 310000, manualPrice: false, total: 1550000, note: '' },
        ],
      },
      {
        id: 'doc_kk_cur1',
        type: 'KK',
        docNo: `KK-${d4}-001`,
        adjustmentDocNo: `DC-${d4}-001`,
        docDate: curDate4,
        warehouseId: 'wh_dau',
        auditor: 'Trần Minh Hải',
        status: 'APPROVED',
        note: 'Kiểm kê Kho Dầu Nhớt',
        createdBy: 'Trần Minh Hải',
        createdAt: curDate4 + 'T08:00:00.000Z',
        approvedAt: curDate4 + 'T08:15:00.000Z',
        lines: [
          { id: 'ln_21', productId: 'pr_nhot08', systemQty: 7, actualQty: 8, diffQty: 1, unitPrice: 450000, diffValue: 450000, note: '' },
        ],
      },
      {
        id: 'doc_pn_draft1',
        type: 'PN',
        docNo: `PN-${d4}-001`,
        docDate: curDate4,
        supplierId: 'pt_ncc1',
        warehouseId: 'wh_tong',
        status: 'DRAFT',
        note: 'Nhập bổ sung hàng sắp hết',
        createdBy: 'Nguyễn Văn An (Thủ kho)',
        createdAt: curDate4 + 'T08:45:00.000Z',
        lines: [
          { id: 'ln_22', productId: 'pr_day04', qty: 10, unitPrice: 120000, total: 1200000, note: '', warehouseId: 'wh_tong', locationText: 'Kệ A3 - Móc 04' },
          { id: 'ln_23', productId: 'pr_bugi03', qty: 10, unitPrice: 165000, total: 1650000, note: '', warehouseId: 'wh_vattu', locationText: 'Kệ B2 - Ngăn 05' },
        ],
      },
    ];

    const auditLogs = [
      { id: 'log_1', timestamp: curDate4 + 'T08:15:00.000Z', actor: 'Trần Minh Hải', action: 'DUYỆT KIỂM KÊ', entityType: 'KK', entityCode: `KK-${d4}-001`, summary: `Kiểm kê Kho Dầu Nhớt (+1 VT-NHOT-08)` },
      { id: 'log_2', timestamp: curDate3 + 'T16:15:00.000Z', actor: 'Trần Minh Hải', action: 'DUYỆT XUẤT', entityType: 'PX', entityCode: `PX-${d3}-003`, summary: 'Xuất 6L VT-DAU-02 & 5 Hộp VT-MO-05' },
      { id: 'log_3', timestamp: curDate2 + 'T10:05:00.000Z', actor: 'Nguyễn Văn An (Thủ kho)', action: 'CHUYỂN KHO', entityType: 'CK', entityCode: `CK-${d2}-001`, summary: 'Chuyển 2 VT-BI-07 (Kho Tổng → Kho Vật Tư)' },
    ];

    return {
      warehouses: warehouses,
      products: products,
      partners: partners,
      documents: documents,
      auditLogs: auditLogs,
    };
  }

  global.KhoSampleData = {
    create: createSampleData,
  };
})(typeof window !== 'undefined' ? window : globalThis);
