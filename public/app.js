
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

async function fetchWithTimeout(url, timeout = 8000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);

  try {
    const response = await fetch(url, {
      cache: "no-store",
      signal: controller.signal
    });

    if (!response.ok) {
      throw new Error("HTTP " + response.status);
    }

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

function render() {
  const q = $("search").value.trim().toLowerCase();

  const rows = allRows.filter(x =>
    (x.symbol + " " + x.name).toLowerCase().includes(q)
  );

  $("rows").innerHTML = rows.slice(0, 250).map(x => `
    <tr>
      <td>
        <b>${esc(x.symbol)}</b>
        <br>
        <small>${esc(x.name)}</small>
      </td>
      <td>${fmt(x.last)}</td>
      <td class="${x.changePct >= 0 ? "positive" : "negative"}">
        ${fmt(x.changePct)}٪
      </td>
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
    const data = await getMarketData();

    allRows = data.rows;

    $("count").textContent = fmt(data.count);
    $("source").textContent = data.source;
    $("best").textContent =
      allRows.length ? fmt(allRows[0].score) : "—";

    $("updated").textContent =
      "آخرین دریافت: " +
      new Date(data.fetchedAt).toLocaleString("fa-IR");

    $("message").textContent = "داده دریافت شد.";
    $("status").textContent = "داده دریافت شد";

    render();

  } catch (error) {
    allRows = [];
    render();

    $("count").textContent = "۰";
    $("source").textContent = "قطع / نامشخص";
    $("best").textContent = "—";

    $("message").textContent =
      "دریافت داده ناموفق بود: " + error.message;

    $("status").textContent = "منبع در دسترس نیست";

  } finally {
    $("refresh").disabled = false;
  }
}

$("refresh").addEventListener("click", load);
$("search").addEventListener("input", render);

load();
