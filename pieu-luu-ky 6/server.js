const express = require("express");
const fs = require("fs");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;
const ADMIN_KEY = process.env.ADMIN_KEY || "doi-khoa-nay";
const WEBHOOK = process.env.SHEET_WEBHOOK_URL || "";   // link Google Apps Script
const SECRET = process.env.SHEET_SECRET || "";         // phải trùng SECRET trong Code.gs

const file = n => path.join(__dirname, "data", n);
const readJSON = (n, fallback) => { try { return JSON.parse(fs.readFileSync(file(n), "utf8")); } catch { return fallback; } };
const catalog = () => readJSON("products.json", { products: [], combos: [] });
const config = () => readJSON("config.json", {});
const readOrders = () => readJSON("orders.json", []);

app.use(express.json({ limit: "5mb" }));
app.use(express.static(path.join(__dirname, "public")));

// Hết hàng: đặt biến SOLD_OUT=1 trên Render (hoặc "soldOut": true trong data/products.json)
const soldOut = p => process.env.SOLD_OUT === "1" || p.soldOut === true;
app.get("/api/catalog", (req, res) => { const c = catalog(); res.json({ ...c, products: c.products.map(p => ({ ...p, soldOut: soldOut(p) })) }); });
app.get("/api/bank", (req, res) => { const c = config(); res.json({ ...c.bank, qr: c.qr, fanpage: c.fanpage }); });

// Mã đơn dự phòng khi chưa nối Google Sheet: PLK01, PLK02, ...
function nextLocalCode() {
  let max = 0;
  for (const o of readOrders()) { const m = /^PLK(\d+)$/.exec(o.code || ""); if (m) max = Math.max(max, +m[1]); }
  return "PLK" + String(max + 1).padStart(2, "0");
}

// Giá luôn tính lại ở server, không tin giá từ trình duyệt
app.post("/api/orders", async (req, res) => {
  const { name, phone, email, address, note, items } = req.body || {};
  if (!name || !/^0\d{9}$/.test(String(phone || "")) || !address)
    return res.status(400).json({ error: "Vui lòng nhập đủ họ tên, số điện thoại (10 số) và địa chỉ." });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(email || "")))
    return res.status(400).json({ error: "Gmail chưa đúng định dạng, ví dụ: ten@gmail.com." });
  if (!Array.isArray(items) || !items.length)
    return res.status(400).json({ error: "Giỏ hàng đang trống." });

  const c = catalog();
  const all = [...c.products, ...c.combos];
  let total = 0, qtyAll = 0;
  const lines = [];
  for (const it of items) {
    const p = all.find(x => x.id === it.id);
    if (p && soldOut(p)) return res.status(409).json({ error: "Hộp ngẫu nhiên đã hết hàng, cảm ơn bạn đã quan tâm!" });
    const qty = Math.floor(Number(it.qty));
    if (!p || !(qty > 0) || qty > 20) return res.status(400).json({ error: "Sản phẩm không hợp lệ." });
    total += p.price * qty; qtyAll += qty;
    lines.push({ id: p.id, name: p.name, price: p.price, qty });
  }

  const cfg = config();
  let code, emailSent = false;
  if (WEBHOOK) {
    try {
      const r = await fetch(WEBHOOK, {
        method: "POST", headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout(25000),
        body: JSON.stringify({ secret: SECRET, name, phone, email, address, note: note || "", qty: qtyAll, total, lines, bank: cfg.bank, fanpage: cfg.fanpage })
      });
      const j = await r.json();
      if (!j.code) throw new Error(j.error || "Không nhận được mã đơn");
      code = j.code; emailSent = !!j.emailSent;
    } catch (e) {
      console.error("Lỗi Google Sheet:", e.message);
      return res.status(502).json({ error: "Hệ thống đang bận, bạn thử đăng ký lại sau ít phút nhé." });
    }
  } else {
    code = nextLocalCode();
  }

  try {   // bản sao dự phòng trên server (có thể mất khi Render deploy lại)
    const orders = readOrders();
    orders.push({ code, name, phone, email, address, note: note || "", lines, total, status: "chờ chuyển khoản", createdAt: new Date().toISOString() });
    fs.writeFileSync(file("orders.json"), JSON.stringify(orders, null, 2));
  } catch (e) { console.error("Không ghi được orders.json:", e.message); }

  res.json({ code, total, emailSent, email });
});

// Nhận biên lai chuyển khoản (ảnh JPEG base64) -> Google Drive qua Apps Script; không có Sheet thì lưu tạm trong data/receipts
const hits = new Map();   // chống gửi dồn dập: tối đa 10 lần / 10 phút / IP
app.post("/api/receipt", async (req, res) => {
  const now = Date.now(), ip = req.ip;
  const recent = (hits.get(ip) || []).filter(t => now - t < 600000);
  if (recent.length >= 10) return res.status(429).json({ error: "Bạn gửi hơi nhiều lần, vui lòng thử lại sau ít phút." });
  hits.set(ip, [...recent, now]);

  const code = String((req.body || {}).code || "").trim().toUpperCase();
  const image = (req.body || {}).image;
  if (!/^PLK\d+$/.test(code)) return res.status(400).json({ error: "Mã đơn chưa đúng, ví dụ: PLK01." });
  if (typeof image !== "string" || image.length < 100 || image.length > 4000000 || !image.startsWith("/9j/"))
    return res.status(400).json({ error: "Ảnh biên lai không hợp lệ hoặc quá nặng." });

  if (WEBHOOK) {
    try {
      const r = await fetch(WEBHOOK, {
        method: "POST", headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout(25000),
        body: JSON.stringify({ secret: SECRET, action: "receipt", code, image })
      });
      const j = await r.json();
      if (j.error === "not_found") return res.status(404).json({ error: "Không tìm thấy mã đơn này, bạn kiểm tra lại giúp mình nhé." });
      if (!j.ok) throw new Error(j.error || "lỗi không rõ");
      return res.json({ ok: true });
    } catch (e) {
      console.error("Lỗi lưu biên lai:", e.message);
      return res.status(502).json({ error: "Hệ thống đang bận, bạn thử gửi lại sau ít phút nhé." });
    }
  }
  if (!readOrders().some(o => o.code === code)) return res.status(404).json({ error: "Không tìm thấy mã đơn này, bạn kiểm tra lại giúp mình nhé." });
  try {
    fs.mkdirSync(file("receipts"), { recursive: true });
    fs.writeFileSync(file("receipts/" + code + "_" + now + ".jpg"), Buffer.from(image, "base64"));
    res.json({ ok: true });
  } catch (e) { console.error("Không lưu được biên lai:", e.message); res.status(500).json({ error: "Không lưu được biên lai, bạn thử lại nhé." }); }
});

// Xem đơn: /admin/orders?key=ADMIN_KEY
app.get("/admin/orders", (req, res) => {
  if (req.query.key !== ADMIN_KEY) return res.status(401).send("Sai khóa quản trị.");
  res.json(readOrders().reverse());
});

app.use((err, req, res, next) => {   // ảnh/JSON quá lớn hoặc sai định dạng
  if (err.type === "entity.too.large") return res.status(413).json({ error: "Ảnh quá nặng, bạn thử ảnh khác nhẹ hơn nhé." });
  if (err.type === "entity.parse.failed") return res.status(400).json({ error: "Dữ liệu gửi lên không hợp lệ." });
  next(err);
});

app.listen(PORT, () => console.log("Piêu Lưu Ký chạy ở cổng " + PORT));
