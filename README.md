# KhoPro ERP — Hệ thống Quản lý Kho (Nhập - Xuất - Tồn)

Ứng dụng web Quản lý Kho (Nhập - Xuất - Tồn) chạy hoàn toàn trên trình duyệt (offline-first, không cần Node.js/CDN ngoài), lưu trữ dữ liệu bền vững bằng **IndexedDB** kết hợp **localStorage** dự phòng và hỗ trợ sao lưu/khôi phục file **JSON**, nhập/xuất **Excel (.xlsx)**.

## Cách mở nhanh trên macOS
- **Cách 1 (Khuyên dùng để IndexedDB luôn cố định origin):** Nhấp đúp file `Mo_Web_Kho.command` (hoặc chạy `./run.sh` trong Terminal). Hệ thống tự khởi chạy local server tại `http://127.0.0.1:8765/index.html` và mở trình duyệt.
- **Cách 2:** Mở trực tiếp file `index.html` bằng Google Chrome / Safari.

## Các phân hệ đã triển khai
1. **Dashboard & Cảnh báo tồn tối thiểu:**
   - Thẻ thống kê: Tổng số mã hàng, Tổng giá trị tồn kho hiện tại, Tổng số phiếu Nhập/Xuất trong tháng, Cảnh báo đặt hàng.
   - Bảng cảnh báo tồn kho tối thiểu theo từng mã hàng (mặc định: `≥ 5` An toàn/Xanh, `≤ 2` Sắp hết/Vàng, `≤ 1` hoặc `0` **Cần nhập**/Đỏ), lọc nhanh danh sách cần đặt mua và tạo nhanh Phiếu Nhập gom đơn.
2. **Danh mục chuẩn (Master Data):**
   - **Hàng hóa:** Mã hàng duy nhất, Tên hàng, ĐVT, Mức tồn tối thiểu, Kho mặc định, Vị trí chi tiết (`Kệ hàng` - `Hộp/Ngăn` - `Mô tả vị trí`), Giá nhập tham khảo.
   - **Kho:** Quản lý nhiều kho độc lập.
   - **Đối tượng:** Nhà cung cấp và Bộ phận / Người nhận hàng.
3. **Phiếu Nhập (PN):** Tự sinh số phiếu `PN-YYYYMMDD-XXX`, bảng 10 cột đúng thứ tự chuẩn, tự điền Tên/ĐVT/Kho/Vị trí/Giá tham khảo khi chọn Mã hàng, tự tính `TT = SL * Giá nhập`.
4. **Phiếu Xuất (PX):** Tự sinh `PX-YYYYMMDD-XXX`, bảng 7 cột đúng thứ tự chuẩn, hiển thị tồn tại kho đang chọn, **cảnh báo & chặn** nếu `SL > tồn kho hiện tại`, tính Giá xuất theo **Bình quân gia quyền** (kèm checkbox ghi đè giá thủ công).
5. **Nghiệp vụ bổ trợ:**
   - **Chuyển kho nội bộ (CK):** Luân chuyển hàng giữa các kho giữ nguyên tổng tồn toàn công ty.
   - **Kiểm kê & Điều chỉnh kho (KK):** Nạp tồn sổ sách, nhập SL thực đếm, tự tính chênh lệch và sinh phiếu điều chỉnh `DC-...` cân bằng tồn.
   - **Khóa dữ liệu & Audit Log:** Phiếu `Đã duyệt` được khóa chỉnh sửa; bấm `Hủy phiếu` để kiểm tra toàn vẹn và hoàn lại tồn kho; lưu đầy đủ lịch sử thao tác.
6. **Báo cáo Tổng hợp N-X-T & Thẻ kho:**
   - Tiêu đề 2 tầng chính xác (`Tồn đầu` | `Nhập` | `Xuất` | `Tồn cuối` + `Thành tiền tồn cuối` + dòng `Tổng cộng`).
   - Bấm vào bất kỳ mã hàng nào để mở **Thẻ kho** chi tiết theo dòng thời gian.
7. **Tiện ích Excel (.xlsx), In phiếu & Backup JSON:**
   - Xuất Báo cáo N-X-T ra `.xlsx` giữ nguyên bố cục tiêu đề 2 tầng.
   - Tải mẫu Excel & Import danh mục hàng hóa + tồn đầu kỳ từ `.xlsx` / `.csv`.
   - In phiếu A4/A5 có khung chữ ký và đọc số tiền bằng chữ tiếng Việt.
   - Xuất/Nhập file sao lưu `.json`.

## Kiểm thử tự động
```bash
/System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc tests/test-engine.js
python3 tests/verify_xlsx.py
```
