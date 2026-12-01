const $ = (id) => document.getElementById(id);
let allRows = [];

function faNumber(value) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return "—";
  return new Intl.NumberFormat("fa-IR", {maximumFractionDigits: 2}).format(value);
}
function render() {
  const q = $("search").value.trim().toLowerCase();
  const rows = allRows.filter(r => (r.symbol || "").toLowerCase().includes(q) || (r.name || "").toLowerCase().includes(q));
  $("rows").innerHTML = rows.slice(0, 500).map(r => {
    const cls = r.changePct > 0 ? "positive" : r.changePct < 0 ? "negative" : "";
    return `<tr>
      <td><strong>${escapeHtml(r.symbol)}</strong></td>
      <td>${faNumber(r.last)}</td><td>${faNumber(r.close)}</td>
      <td class="${cls}">${r.changePct === null ? "—" : faNumber(r.changePct) + "٪"}</td>
      <td>${faNumber(r.volume)}</td><td>${faNumber(r.value)}</td>
    </tr>`;
  }).join("") || `<tr><td colspan="6" class="empty">نمادی پیدا نشد.</td></tr>`;
}
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
}
async function refresh() {
  const btn = $("refresh");
  btn.disabled = true; btn.textContent = "در حال دریافت…";
  $("message").className = "message";
  $("message").textContent = "در حال ارتباط با منبع داده بازار…";
  $("status").textContent = "در حال بررسی";
  try {
    const res = await fetch("/api/market", {cache:"no-store"});
    const data = await res.json();
    if (!res.ok || !data.ok) throw new Error(data.error || "دریافت داده ناموفق بود.");
    allRows = data.rows || [];
    $("count").textContent = faNumber(data.count);
    $("updated").textContent = new Date(data.fetchedAt).toLocaleTimeString("fa-IR");
    $("status").textContent = "متصل";
    $("message").textContent = `داده با موفقیت دریافت شد. ${faNumber(data.count)} نماد در فهرست وجود دارد. این اطلاعات صرفاً داده خام بازار است و هنوز سیگنال معاملاتی نیست.`;
    render();
  } catch (e) {
    $("status").textContent = "خطا در اتصال";
    $("message").className = "message error";
    $("message").textContent = e.message + " اگر خارج از ایران هستید، ممکن است منبع داده دسترسی IP را محدود کرده باشد.";
    $("rows").innerHTML = `<tr><td colspan="6" class="empty">داده واقعی دریافت نشد؛ اطلاعات ساختگی نمایش داده نمی‌شود.</td></tr>`;
    $("count").textContent = "—"; $("updated").textContent = "—";
  } finally {
    btn.disabled = false; btn.textContent = "به‌روزرسانی داده";
  }
}
$("refresh").addEventListener("click", refresh);
$("search").addEventListener("input", render);
