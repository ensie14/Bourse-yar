const $ = id => document.getElementById(id);
let allRows = [];
let historyByCode = {};

const DATA_URL =
  "https://raw.githubusercontent.com/ensie14/Bourse-yar/main/data/market.json";
const HISTORY_URL =
  "https://raw.githubusercontent.com/ensie14/Bourse-yar/main/data/history.json";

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

async function fetchWithTimeout(url, timeout = 12000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);

  try {
    const response = await fetch(url, {
      cache: "no-store",
      signal: controller.signal
    });
    if (!response.ok) throw new Error("HTTP " + response.status);
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

async function getMarketData() {
  let lastError;

  for (const url of ["/api/market", DATA_URL]) {
    try {
      const data = await fetchWithTimeout(url);
      if (!data.ok || !Array.isArray(data.rows)) {
        throw new Error("پاسخ داده معتبر نیست");
      }
      return data;
    } catch (error) {
      lastError = error;
    }
  }

  throw lastError || new Error("دریافت داده ناموفق بود");
}

async function getHistoryData() {
  for (const url of ["/api/history", HISTORY_URL]) {
    try {
      const data = await fetchWithTimeout(url);
      if (data.ok && data.summary && typeof data.summary === "object") {
        return data;
      }
    } catch (_) {
      // Historical data is optional; live market data remains usable.
    }
  }
  return null;
}

function render() {
  const q = $("search").value.trim().toLowerCase();

  const rows = allRows.filter(x =>
    (x.symbol + " " + x.name).toLowerCase().includes(q)
  );

  $("rows").innerHTML = rows.slice(0, 250).map(x => {
    const h = historyByCode[x.insCode] || {};
    const ratio = Number(h.avgVol5) > 0
      ? Number(x.volume || 0) / Number(h.avgVol5)
      : null;

    return `
      <tr>
        <td><b>${esc(x.symbol)}</b><br><small>${esc(x.name)}</small></td>
        <td>${fmt(x.last)}</td>
        <td class="${x.changePct >= 0 ? "positive" : "negative"}">${fmt(x.changePct)}٪</td>
        <td>${ratio === null ? "—" : fmt(ratio) + "x"}</td>
        <td>${h.avgVol5 ? fmt(h.avgVol5) : "—"}</td>
        <td>${h.avgVol20 ? fmt(h.avgVol20) : "—"}</td>
        <td class="score">${fmt(x.score)}</td>
        <td>${esc((x.reasons || []).join("، ") || "نشانه کافی ندارد")}</td>
      </tr>
    `;
  }).join("");
}

async function load() {
  $("refresh").disabled = true;
  $("message").textContent = "در حال دریافت داده واقعی بازار…";
  $("status").textContent = "در حال دریافت";

  try {
    const [data, history] = await Promise.all([
      getMarketData(),
      getHistoryData()
    ]);

    allRows = data.rows;
    historyByCode = history?.summary || {};

    $("count").textContent = fmt(data.count);
    $("source").textContent = data.source;
    $("best").textContent = allRows.length ? fmt(allRows[0].score) : "—";
    $("updated").textContent =
      "آخرین دریافت بازار: " +
      new Date(data.fetchedAt).toLocaleString("fa-IR");

    const historyDate = history?.updatedAt
      ? new Date(history.updatedAt).toLocaleString("fa-IR")
      : "هنوز آماده نشده";
    $("historyUpdated").textContent = "آخرین به‌روزرسانی تاریخچه: " + historyDate;

    const withHistory = Object.keys(historyByCode).length;
    $("message").textContent = history
      ? `داده بازار دریافت شد؛ تاریخچه برای ${fmt(withHistory)} نماد موجود است.`
      : "داده بازار دریافت شد؛ تاریخچه روزانه هنوز آماده نیست.";

    $("status").textContent = "داده دریافت شد";
    render();

  } catch (error) {
    allRows = [];
    historyByCode = {};
    render();

    $("count").textContent = "۰";
    $("source").textContent = "قطع / نامشخص";
    $("best").textContent = "—";
    $("message").textContent = "دریافت داده ناموفق بود: " + error.message;
    $("status").textContent = "منبع در دسترس نیست";

  } finally {
    $("refresh").disabled = false;
  }
}

$("refresh").addEventListener("click", load);
$("search").addEventListener("input", render);
load();
