
const $ = id => document.getElementById(id);
let allRows = [];

const DATA_URL =
  "https://raw.githubusercontent.com/ensie14/Bourse-yar/main/data/market.json";

function fmt(v) {
  return Number(v || 0).toLocaleString("fa-IR", {
    maximumFractionDigits: 2
  });
}

function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[c]));
}

async function getMarketData() {
  let lastError;

  for (const url of ["/api/market", DATA_URL]) {
    try {
      const r = await fetch(url, { cache: "no-store" });

      if (!r.ok) throw new Error("HTTP " + r.status);

      const d = await r.json();

      if (!d.ok || !Array.isArray(d.rows)) {
        throw new Error("پاسخ داده معتبر نیست");
      }

      return d;
    } catch (e) {
      lastError = e;
    }
  }

  throw lastError;
}

function render() {
  const q = $("search").value.trim().toLowerCase();

  const rows = allRows.filter(x =>
    (x.symbol + " " + x.name).toLowerCase().includes(q)
  );

  $("rows").innerHTML = rows.slice(0, 250).map(x => `
    <tr>
      <td><b>${esc(x.symbol)}</b><br><small>${esc(x.name)}</small></td>
      <td>${fmt(x.last)}</td>
      <td class="${x.changePct >= 0 ? "positive" : "negative"}">${fmt(x.changePct)}٪</td>
      <td>${fmt(x.volumeRatio)}x</td>
      <td class="score">${fmt(x.score)}</td>
      <td>${esc((x.reasons || []).join("، ") || "نشانه کافی ندارد")}</td>
    </tr>
  `).join("");
}

async function load() {
  $("refresh").disabled = true;
  $("message").textContent = "در حال دریافت داده واقعی بازار…";
  $("status").textContent = "در حال دریافت";

  try {
    const d = await getMarketData();

    allRows = d.rows;
    $("count").textContent = fmt(d.count);
    $("source").textContent = d.source;
    $("best").textContent = allRows.length ? fmt(allRows[0].score) : "—";
    $("updated").textContent =
      "آخرین دریافت: " + new Date(d.fetchedAt).toLocaleString("fa-IR");

    $("message").textContent = "داده دریافت شد.";
    $("status").textContent = "داده دریافت شد";

    render();
  } catch (e) {
    allRows = [];
    render();

    $("count").textContent = "۰";
    $("source").textContent = "قطع / نامشخص";
    $("best").textContent = "—";
    $("message").textContent =
      "دریافت داده ناموفق بود: " + e.message;
    $("status").textContent = "منبع در دسترس نیست";
  } finally {
    $("refresh").disabled = false;
  }
}

$("refresh").addEventListener("click", load);
$("search").addEventListener("input", render);
load();
