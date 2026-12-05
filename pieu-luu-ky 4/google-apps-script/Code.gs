// Dán toàn bộ file này vào Google Sheet: Tiện ích mở rộng > Apps Script
const SECRET = "DOI_CHUOI_BI_MAT_NAY";   // đặt chuỗi bất kỳ, và điền y hệt vào SHEET_SECRET trên Render
const SHEET_NAME = "Đơn hàng";
const HEADERS = ["Mã đơn", "Thời gian", "Họ tên", "SĐT", "Gmail", "Địa chỉ", "Ghi chú", "Số lượng", "Tổng tiền (₫)", "Trạng thái", "Email xác nhận"];

function doPost(e) {
  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    const d = JSON.parse(e.postData.contents);
    if (d.secret !== SECRET) return out({ error: "unauthorized" });

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sh = ss.getSheetByName(SHEET_NAME) || ss.insertSheet(SHEET_NAME);
    if (sh.getLastRow() === 0) {
      sh.appendRow(HEADERS);
      sh.setFrozenRows(1);
      sh.getRange("D:D").setNumberFormat("@");   // giữ số 0 đầu của SĐT
    }

    // Mã tiếp theo = số lớn nhất đang có + 1 (PLK01, PLK02, ...)
    let max = 0;
    if (sh.getLastRow() > 1) {
      sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues().forEach(r => {
        const m = String(r[0]).match(/^PLK(\d+)$/);
        if (m) max = Math.max(max, parseInt(m[1], 10));
      });
    }
    const code = "PLK" + String(max + 1).padStart(2, "0");

    sh.appendRow([code, new Date(), d.name, d.phone, d.email, d.address, d.note, d.qty, d.total, "Chờ chuyển khoản", ""]);
    const row = sh.getLastRow();

    let status = "Đã gửi";
    try {
      MailApp.sendEmail({
        to: d.email,
        subject: "[Piêu Lưu Ký] Xác nhận đơn " + code,
        htmlBody: mailHtml(d, code),
        name: "Piêu Lưu Ký"
      });
    } catch (err) {
      status = "Lỗi: " + err.message;
    }
    sh.getRange(row, 11).setValue(status);
    return out({ code: code, emailSent: status === "Đã gửi" });
  } catch (err) {
    return out({ error: String(err) });
  } finally {
    lock.releaseLock();
  }
}

function out(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
function esc(s) {
  return String(s || "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
}
function money(n) {
  return String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ".") + " ₫";
}
function mailHtml(d, code) {
  const items = (d.lines || []).map(l => esc(l.name) + " × " + l.qty).join("<br>");
  return `<div style="font-family:Arial,sans-serif;max-width:560px;line-height:1.6;color:#16302b">
    <h2 style="color:#b3141c">Piêu Lưu Ký đã nhận đơn của bạn</h2>
    <p>Chào ${esc(d.name)}, đây là thông tin đơn hàng của bạn:</p>
    <p><b>Mã đơn:</b> ${code}<br><b>Sản phẩm:</b><br>${items}<br><b>Tổng thanh toán:</b> ${money(d.total)}<br>
    <b>Địa chỉ nhận hàng:</b> ${esc(d.address)}<br><b>Số điện thoại:</b> ${esc(d.phone)}</p>
    <p><b>Thông tin chuyển khoản</b><br>
    Ngân hàng: ${esc(d.bank.name)}<br>Số tài khoản: ${esc(d.bank.account)}<br>Chủ tài khoản: ${esc(d.bank.owner)}<br>
    Số tiền: ${money(d.total)}<br>Nội dung chuyển khoản: <b>${code}</b></p>
    <p>Nếu có thắc mắc gì về đơn hàng, bạn vui lòng nhắn tin qua <a href="${esc(d.fanpage)}">fanpage</a> để chúng mình hỗ trợ nha! 💌</p>
  </div>`;
}
