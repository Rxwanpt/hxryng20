# Hướng dẫn Public Web Quản Lý Kho (0đ, dùng chung kiểu Render Free + Turso Free)

Web sử dụng **FastAPI + SQLite**, không yêu cầu mật khẩu đăng nhập theo cấu hình mặc định:
- Khi chạy trên máy Mac: lưu trực tiếp vào `data/kho.db`.
- Khi chạy trên Render + Turso: tự động lưu toàn bộ dữ liệu lên **Turso Cloud SQLite** (tắt máy tính hay Render ngủ vẫn còn nguyên dữ liệu 100%).

*(Lưu ý: ở gói Render Free, nếu 15 phút không có người mở, web sẽ tạm ngủ; lần mở lại tiếp theo cần đợi 30–50 giây để web bật dậy, dữ liệu vẫn nguyên vẹn.)*

---

## Bước 1: Đẩy code lên GitHub
1. Vào https://github.com → đăng nhập tài khoản GitHub (có thể dùng chung tài khoản của web Nhân sự).
2. Bấm dấu **+** góc phải → **New repository** → đặt tên ví dụ `he-thong-quan-ly-kho` → chọn **Private** → **Create repository**.
3. Trong trang repo vừa tạo, bấm **uploading an existing file**, kéo thả toàn bộ file/thư mục trong `he-thong-quan-ly-kho` (trừ thư mục `data/`) lên rồi bấm **Commit changes**.

## Bước 2: Tạo Database trên Turso (0đ)
Bạn có thể dùng chung chính tài khoản Turso của web Nhân sự:
1. Vào https://turso.tech → vào **Databases** → **Create Database** → đặt tên ví dụ `kho-hang` → chọn region gần nhất (Singapore hoặc Tokyo) → **Create**.
2. Bấm **Create Token** / **Generate Token** (chọn *No Expiration*, quyền *Read & Write*) để lấy 2 giá trị:
   - `TURSO_DATABASE_URL` (dạng `libsql://kho-hang-....turso.io`)
   - `TURSO_AUTH_TOKEN` (chuỗi token dài)

## Bước 3: Bật web trên Render (0đ)
Dùng chung tài khoản Render của web Nhân sự:
1. Vào https://render.com → bấm **New +** → **Blueprint** → chọn repo `he-thong-quan-ly-kho` → **Connect**.
2. Render tự đọc file `render.yaml` và hỏi 2 ô biến môi trường:
   - `TURSO_DATABASE_URL`: dán link `libsql://...` ở Bước 2
   - `TURSO_AUTH_TOKEN`: dán token ở Bước 2
3. Bấm **Deploy Blueprint**, đợi 2–3 phút là có link `https://he-thong-quan-ly-kho.onrender.com` để dùng chung mọi nơi.

## Chuyển dữ liệu đang có trên máy lên web public (nếu cần)
1. Mở web đang chạy trên máy Mac → bấm **Sao lưu & Cài đặt** → **Tải file sao lưu (.json)**.
2. Mở link web Render mới → bấm **Sao lưu & Cài đặt** → **Khôi phục từ file (.json)** → chọn file vừa tải.
