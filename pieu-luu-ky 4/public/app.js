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
let product = null, qty = 1;
function paint() {
  $("#qty").textContent = qty;
  if (product) { $("#unitPrice").textContent = vnd(product.price); $("#total").textContent = vnd(product.price * qty); }
}
$("#inc").onclick = () => { qty = Math.min(20, qty + 1); paint(); };
$("#dec").onclick = () => { qty = Math.max(1, qty - 1); paint(); };
fetch("/api/catalog").then(r => r.json()).then(c => { product = c.products[0]; paint(); });

$("#orderForm").addEventListener("submit", async e => {
  e.preventDefault();
  const err = $("#formError"); err.textContent = "";
  const f = Object.fromEntries(new FormData(e.target));
  if (!product) return err.textContent = "Đang tải sản phẩm, vui lòng thử lại sau vài giây.";
  if (!f.name.trim() || !f.address.trim()) return err.textContent = "Vui lòng nhập họ tên và địa chỉ.";
  if (!/^0\d{9}$/.test(f.phone)) return err.textContent = "Số điện thoại cần đủ 10 số, bắt đầu bằng 0.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(f.email.trim())) return err.textContent = "Gmail chưa đúng định dạng, ví dụ: ten@gmail.com.";
  if (!$("#agree").checked) return err.textContent = "Bạn cần tick xác nhận trước khi đăng ký.";
  const btn = $("#submitBtn"); btn.disabled = true; btn.textContent = "Đang tạo đơn...";
  try {
    const r = await fetch("/api/orders", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...f, email: f.email.trim(), items: [{ id: product.id, qty }] }) });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error || "Không tạo được đơn.");
    const bank = await (await fetch("/api/bank")).json();
    $("#payCode").textContent = d.code;
    $("#mailNote").textContent = d.emailSent
      ? `Chúng mình đã gửi email xác nhận tới ${d.email}. Nếu chưa thấy, bạn kiểm tra thêm mục Spam nhé.`
      : `Đơn của bạn đã được ghi nhận. Hãy lưu lại mã đơn ${d.code}; email xác nhận tới ${d.email} chưa gửi được, bạn nhắn fanpage để được hỗ trợ.`;
    $("#bankName").textContent = bank.name; $("#bankAcc").textContent = bank.account; $("#bankOwner").textContent = bank.owner;
    $("#payAmount").textContent = vnd(d.total); $("#payNote").textContent = d.code;
    if (bank.qr) $("#qrImg").src = bank.qr;
    if (bank.fanpage) $("#fanpageLink").href = bank.fanpage;
    $("#payBox").hidden = false; $("#payBox").scrollIntoView({ behavior: "smooth" });
  } catch (x) { err.textContent = x.message; }
  btn.disabled = false; btn.textContent = "Đăng ký mua";
});
