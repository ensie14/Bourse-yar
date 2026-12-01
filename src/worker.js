const API =
  "https://cdn.tsetmc.com/api/ClosingPrice/GetMarketWatch" +
  "?market=0" +
  "&industrialGroup=" +
  "&paperTypes%5B0%5D=1" +
  "&paperTypes%5B1%5D=2" +
  "&paperTypes%5B2%5D=3" +
  "&paperTypes%5B3%5D=4" +
  "&paperTypes%5B4%5D=5" +
  "&paperTypes%5B5%5D=6" +
  "&paperTypes%5B6%5D=7" +
  "&paperTypes%5B7%5D=8" +
  "&paperTypes%5B8%5D=9" +
  "&showTraded=false" +
  "&withBestLimits=false" +
  "&hEven=0&RefID=0";

const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36";

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/health") {
      return json({ ok: true, app: "BourseYar" });
    }

    if (url.pathname === "/api/market") {
      const result = await getMarket();
      return json(result, result.ok ? 200 : 503);
    }

    if (url.pathname.startsWith("/api/")) {
      return json({ ok: false, error: "API not found" }, 404);
    }

    return env.ASSETS.fetch(request);
  }
};

async function getMarket() {
  try {
    const response = await fetch(API, {
      headers: {
        "User-Agent": UA,
        "Accept": "application/json, text/plain, */*",
        "Referer": "https://www.tsetmc.com/"
      },
      signal: AbortSignal.timeout(20000)
    });

    if (!response.ok) {
      throw new Error("TSETMC HTTP " + response.status);
    }

    const raw = await response.text();

    let data;
    try {
      data = JSON.parse(raw);
    } catch {
      throw new Error("پاسخ منبع JSON نیست؛ احتمال محدودیت دسترسی");
    }

    const sourceRows = data.marketwatch;

    if (!Array.isArray(sourceRows)) {
      throw new Error("ساختار پاسخ بازار معتبر نیست");
    }

    if (sourceRows.length === 0) {
      throw new Error("منبع بازار فهرست خالی برگرداند");
    }

    const rows = [];

    for (const item of sourceRows) {
      const symbol = String(item.lVal18AFC || "").trim();
      const last = Number(item.pDrCotVal);
      const close = Number(item.pClosing);
      const yesterday = Number(item.priceYesterday);
      const volume = Number(item.qTotTran5J);
      const baseVolume = Number(item.baseVol);
      const trades = Number(item.zTotTran);

      if (!symbol || !last || !yesterday) continue;

      const changePct = ((close - yesterday) / yesterday) * 100;
      const lastChangePct = ((last - yesterday) / yesterday) * 100;
      const volumeRatio =
        baseVolume > 0 ? volume / baseVolume : 0;

      let score = 0;
      const reasons = [];

      if (changePct > 0 && changePct < 5) {
        score += 25;
        reasons.push("بازده مثبت");
      }

      if (lastChangePct > changePct) {
        score += 15;
        reasons.push("آخرین قیمت بالاتر از پایانی");
      }

      if (volumeRatio >= 1.5) {
        score += 25;
        reasons.push("حجم بالا");
      } else if (volumeRatio >= 1) {
        score += 12;
        reasons.push("حجم مناسب");
      }

      if (trades > 100) {
        score += 10;
        reasons.push("تعداد معاملات مناسب");
      }

      if (changePct >= 5) score -= 15;
      if (changePct < 0) score -= 30;

      rows.push({
        symbol,
        name: String(item.lVal30 || ""),
        last,
        close,
        yesterday,
        changePct,
        lastChangePct,
        volume,
        baseVolume,
        volumeRatio,
        trades,
        score: Math.max(0, Math.min(100, score)),
        reasons
      });
    }

    if (!rows.length) {
      throw new Error("داده دریافت شد اما نمادی استخراج نشد");
    }

    rows.sort((a, b) => b.score - a.score);

    return {
      ok: true,
      source: "TSETMC CDN API",
      fetchedAt: new Date().toISOString(),
      count: rows.length,
      rows
    };

  } catch (error) {
    return {
      ok: false,
      count: 0,
      rows: [],
      error: error.name === "TimeoutError"
        ? "مهلت اتصال به TSETMC تمام شد"
        : error.message,
      note: "داده واقعی دریافت نشد؛ سیگنال ساختگی تولید نشده است."
    };
  }
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    }
  });
}
