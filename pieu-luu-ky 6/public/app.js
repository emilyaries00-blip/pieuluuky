const $ = s => document.querySelector(s);
const vnd = n => n.toLocaleString("vi-VN") + " ₫";

/* ---- 3 tab: bấm tab nào hiện đúng phần đó ---- */
const TABS = ["tong-quan", "phong-tren-ban", "su-kien"];
function showTab() {
  let id = location.hash.slice(1);
  if (!TABS.includes(id)) id = "tong-quan";
  TABS.forEach(t => { document.getElementById(t).hidden = t !== id; });
  document.querySelectorAll("[data-tab]").forEach(a => {
    if (a.dataset.tab === id) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
  });
  window.scrollTo(0, 0);
}
window.addEventListener("hashchange", showTab);
showTab();

/* ---- đặt hàng ---- */
let product = null, qty = 1, orderCode = "";
function paint() {
  $("#qty").textContent = qty;
  if (product) {
    $("#unitPrice").textContent = vnd(product.price);
    $("#total").textContent = vnd(product.price * qty);
  }
}
$("#inc").onclick = () => { qty = Math.min(20, qty + 1); paint(); };
$("#dec").onclick = () => { qty = Math.max(1, qty - 1); paint(); };
/* thông tin chuyển khoản: hiện sẵn trong ô riêng */
fetch("/api/bank").then(r => r.json()).then(bank => {
  $("#bankName").textContent = bank.name || ""; $("#bankAcc").textContent = bank.account || ""; $("#bankOwner").textContent = bank.owner || "";
  if (bank.qr) $("#qrImg").src = bank.qr;
  if (bank.fanpage) $("#fanpageLink").href = bank.fanpage;
}).catch(() => {});
function markSoldOut() {
  $("#soldBanner").hidden = false; $("#soldStamp").hidden = false; $("#order").classList.add("soldout");
  $("#orderForm").querySelectorAll("input,textarea,button").forEach(x => x.disabled = true);
  $("#inc").disabled = $("#dec").disabled = true; $("#submitBtn").textContent = "Hết hàng";
}
fetch("/api/catalog").then(r => r.json()).then(c => { product = c.products[0]; paint(); if (product && product.soldOut) markSoldOut(); });

$("#orderForm").addEventListener("submit", async e => {
  e.preventDefault();
  const err = $("#formError"); err.textContent = "";
  const f = Object.fromEntries(new FormData(e.target));
  if (!product) return err.textContent = "Đang tải sản phẩm, vui lòng thử lại sau vài giây.";
  if (!f.name.trim() || !f.address.trim()) return err.textContent = "Vui lòng nhập họ tên và địa chỉ.";
  if (!/^0\d{9}$/.test(f.phone)) return err.textContent = "Số điện thoại cần đủ 10 số, bắt đầu bằng 0.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim())) return err.textContent = "Gmail chưa đúng định dạng, ví dụ: ten@gmail.com.";
  if (!$("#agree").checked) return err.textContent = "Bạn cần tick xác nhận trước khi đăng ký.";
  if (rFile.files[0] && !rFile.files[0].type.startsWith("image/")) return err.textContent = "Biên lai cần là file ảnh (JPG, PNG...).";
  const btn = $("#submitBtn"); btn.disabled = true; btn.textContent = "Đang tạo đơn...";
  try {
    const r = await fetch("/api/orders", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...f, email: f.email.trim(), items: [{ id: product.id, qty }] }) });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error || "Không tạo được đơn.");
    $("#payCode").textContent = d.code;
    $("#mailNote").textContent = d.emailSent
      ? `Chúng mình đã gửi email xác nhận tới ${d.email}. Nếu chưa thấy, bạn kiểm tra thêm mục Spam nhé.`
      : `Đơn của bạn đã được ghi nhận. Hãy lưu lại mã đơn ${d.code}; email xác nhận tới ${d.email} chưa gửi được, bạn nhắn fanpage để được hỗ trợ.`;
    orderCode = d.code;
    $("#payBox").hidden = false; $("#payBox").scrollIntoView({ behavior: "smooth" });
    afterOrder(d.code);
  } catch (x) { err.textContent = x.message; }
  btn.disabled = false; btn.textContent = "Đăng ký mua";
});

/* ---- biên lai chuyển khoản (1 dòng trong form đăng ký) ---- */
const rFile = $("#receiptFile"), rMsg = $("#receiptMsg"), rPrev = $("#receiptPreview"), rBtn = $("#receiptBtn");
const say = (t, ok = true) => { rMsg.textContent = t; rMsg.classList.toggle("ok", ok); };
rFile.addEventListener("change", () => {
  const f = rFile.files[0];
  if (f && f.type.startsWith("image/")) { rPrev.src = URL.createObjectURL(f); rPrev.hidden = false; } else rPrev.hidden = true;
});

// Thu nhỏ ảnh về tối đa 1600px, lưu JPEG để file nhẹ và gửi nhanh
function toJpegBase64(file, max = 1600) {
  return new Promise((ok, no) => {
    const url = URL.createObjectURL(file), img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      ok(c.toDataURL("image/jpeg", 0.82).split(",")[1]);
    };
    img.onerror = () => { URL.revokeObjectURL(url); no(new Error("Không đọc được ảnh này, bạn thử chụp màn hình biên lai rồi tải lại nhé.")); };
    img.src = url;
  });
}

async function sendReceipt(code, file) {
  const image = await toJpegBase64(file);
  const r = await fetch("/api/receipt", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code, image }) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || "Không gửi được biên lai, bạn thử lại nhé.");
}

// Đã có mã đơn: gửi biên lai ngay nếu khách đã chọn ảnh, chưa chọn thì hướng dẫn gửi sau
async function afterOrder(code) {
  const f = rFile.files[0];
  if (!f) { rBtn.hidden = false; return say("Chuyển khoản xong, bạn chọn ảnh ở dòng “Biên lai chuyển khoản” phía trên rồi bấm Gửi biên lai nhé."); }
  say("Đang gửi biên lai...");
  try { await sendReceipt(code, f); rBtn.hidden = true; say(`Đã nhận biên lai của đơn ${code}. Cảm ơn bạn nha! 💌`); }
  catch (x) { rBtn.hidden = false; say(x.message, false); }
}
rBtn.addEventListener("click", async () => {
  const f = rFile.files[0];
  if (!f) return say("Bạn chưa chọn ảnh ở dòng “Biên lai chuyển khoản”.", false);
  if (!f.type.startsWith("image/")) return say("Vui lòng chọn file ảnh (JPG, PNG...).", false);
  rBtn.disabled = true; say("Đang gửi biên lai...");
  try { await sendReceipt(orderCode, f); rBtn.hidden = true; say(`Đã nhận biên lai của đơn ${orderCode}. Cảm ơn bạn nha! 💌`); }
  catch (x) { say(x.message, false); }
  rBtn.disabled = false;
});

