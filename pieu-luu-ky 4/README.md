# Piêu Lưu Ký — web 3 tab (Tổng quan, Phỗng Trên Bản, Sự kiện)

Chạy thử ở máy: `npm install && npm start` rồi mở http://localhost:3000

## Chỉnh nội dung
- Giá hộp phỗng: `data/products.json` (55.000 ₫).
- Thông tin chuyển khoản, link fanpage, ảnh QR: `data/config.json` (ảnh QR thay ở `public/assets/qr.jpg`).
- Ảnh nền: `public/assets/bg.png`.
- Font: bỏ file vào `public/fonts` theo hướng dẫn trong `public/fonts/README.txt`.

## Nối Google Sheet và email xác nhận
1. Tạo Google Sheet mới, vào Tiện ích mở rộng > Apps Script, dán nội dung `google-apps-script/Code.gs`.
2. Đổi `SECRET` trong file thành một chuỗi bí mật bất kỳ.
3. Deploy > Triển khai mới > loại Ứng dụng web. "Thực thi bằng" chọn Tôi, "Ai có quyền truy cập" chọn Bất kỳ ai. Cấp quyền khi Google hỏi, rồi copy link kết thúc bằng `/exec`.
4. Trên Render > Environment, thêm hai biến: `SHEET_WEBHOOK_URL` (link vừa copy) và `SHEET_SECRET` (đúng chuỗi ở bước 2).
5. Khách tải biên lai ở ô "Tải biên lai chuyển khoản": ảnh được lưu vào thư mục Google Drive "Biên lai Piêu Lưu Ký", link ghi vào cột "Biên lai" của đơn, trạng thái đổi thành "Đã gửi biên lai". Mỗi lần sửa Code.gs phải Deploy > Quản lý bản triển khai > Sửa > Phiên bản mới.
6. Mỗi đơn mới sẽ tự thêm một dòng vào sheet "Đơn hàng", mã đơn tăng dần PLK01, PLK02..., và email xác nhận được gửi từ Gmail của chủ Sheet.

Chưa điền hai biến này thì web vẫn chạy, mã đơn đánh số tại server nhưng không có Sheet và email.
