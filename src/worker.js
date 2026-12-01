const MARKET_WATCH_URL =
  "https://cdn.tsetmc.com/api/ClosingPrice/GetMarketWatch?market=0&paperTypes[0]=1&paperTypes[1]=2&paperTypes[2]=3&paperTypes[3]=4&paperTypes[4]=5&paperTypes[5]=6&paperTypes[6]=7&paperTypes[7]=8&paperTypes[8]=9&withBestLimits=false&hEven=0&RefID=0";

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
      "access-control-allow-origin": "*"
    }
  });
}

function firstDefined(obj, keys) {
  for (const key of keys) {
    if (obj && obj[key] !== undefined && obj[key] !== null) return obj[key];
  }
  return null;
}

function normalizeRow(row) {
  const last = Number(firstDefined(row, ["pl", "pDrCotVal", "lastPrice"]));
  const close = Number(firstDefined(row, ["pc", "pClosing", "closingPrice"]));
  const yesterday = Number(firstDefined(row, ["py", "priceYesterday"]));
  const volume = Number(firstDefined(row, ["qTotTran5J", "volume"]));
  const value = Number(firstDefined(row, ["qTotCap", "value"]));
  const baseVolume = Number(firstDefined(row, ["baseVol", "baseVolume"]));
  const symbol = firstDefined(row, ["lVal18AFC", "symbol", "insName"]) || "نامشخص";
  const name = firstDefined(row, ["lVal30", "name"]) || symbol;
  const pct = yesterday > 0 && Number.isFinite(close)
    ? ((close - yesterday) / yesterday) * 100
    : null;

  return {
    symbol: String(symbol),
    name: String(name),
    last: Number.isFinite(last) ? last : null,
    close: Number.isFinite(close) ? close : null,
    yesterday: Number.isFinite(yesterday) ? yesterday : null,
    changePct: pct,
    volume: Number.isFinite(volume) ? volume : null,
    value: Number.isFinite(value) ? value : null,
    baseVolume: Number.isFinite(baseVolume) ? baseVolume : null
  };
}

async function getMarketWatch() {
  const response = await fetch(MARKET_WATCH_URL, {
    headers: {
      "user-agent": "Mozilla/5.0 BourseYar/0.1",
      "accept": "application/json, text/plain, */*",
      "referer": "https://www.tsetmc.com/"
    }
  });

  if (!response.ok) {
    throw new Error(`TSETMC پاسخ HTTP ${response.status} برگرداند.`);
  }

  const rawText = await response.text();
  if (rawText.includes("مسدود") || rawText.includes("دسترسی شما") ||
      rawText.includes("General Error Detected") || rawText.trim().startsWith("<")) {
    throw new Error("منبع داده دسترسی را مسدود کرده یا پاسخ JSON نیست. ممکن است به IP ایران نیاز باشد.");
  }

  let payload;
  try { payload = JSON.parse(rawText); }
  catch { throw new Error("پاسخ منبع داده قابل‌خواندن نیست."); }

  const rows = payload.marketwatch || payload.marketWatch || payload;
  if (!Array.isArray(rows)) {
    throw new Error("ساختار پاسخ بازار با نسخه فعلی برنامه سازگار نیست.");
  }

  return rows.map(normalizeRow).filter(x => x.symbol !== "نامشخص");
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/health") {
      return json({ ok: true, app: "BourseYar", version: "0.1.0" });
    }

    if (url.pathname === "/api/market") {
      try {
        const rows = await getMarketWatch();
        return json({
          ok: true,
          source: "TSETMC public market watch",
          fetchedAt: new Date().toISOString(),
          count: rows.length,
          rows
        });
      } catch (error) {
        return json({
          ok: false,
          error: error.message,
          rows: [],
          note: "هیچ داده یا سیگنال ساختگی جایگزین نشده است."
        }, 503);
      }
    }

    return env.ASSETS.fetch(request);
  }
};
