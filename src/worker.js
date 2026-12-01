const SOURCES = [
  "https://old.tsetmc.com/tsev2/data/MarketWatchInit.aspx?h=0&r=0",
  "https://members.tsetmc.com/tsev2/data/MarketWatchInit.aspx?h=0&r=0"
];

const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36";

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
  const errors = [];

  for (const endpoint of SOURCES) {
    try {
      const response = await fetch(endpoint, {
        headers: {
          "User-Agent": UA,
          "Referer": "https://www.tsetmc.com/",
          "Accept": "*/*"
        },
        signal: AbortSignal.timeout(15000)
      });

      if (!response.ok) throw new Error("HTTP " + response.status);

      const raw = await response.text();
      const sections = raw.replace(/^\uFEFF/, "").split("@");

      if (sections.length < 3) {
        throw new Error("ساختار پاسخ نامعتبر است");
      }

      const rows = [];

      for (const line of sections[2].split(";")) {
        const c = line.split(",");
        if (c.length < 16) continue;

        const symbol = String(c[2] || "").trim();
        const last = Number(c[7]);
        const close = Number(c[6]);
        const yesterday = Number(c[13]);
        const volume = Number(c[9]);
        const baseVolume = Number(c[15]);

        if (!symbol || !last || !yesterday) continue;

        const changePct = ((close - yesterday) / yesterday) * 100;
        const lastChangePct = ((last - yesterday) / yesterday) * 100;
        const volumeRatio = baseVolume > 0 ? volume / baseVolume : 0;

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

        if (Number(c[8]) > 100) {
          score += 10;
          reasons.push("تعداد معاملات مناسب");
        }

        if (changePct >= 5) score -= 15;
        if (changePct < 0) score -= 30;

        rows.push({
          symbol,
          name: String(c[3] || "").trim(),
          last,
          close,
          yesterday,
          changePct,
          lastChangePct,
          volume,
          baseVolume,
          volumeRatio,
          trades: Number(c[8]) || 0,
          score: Math.max(0, Math.min(100, score)),
          reasons
        });
      }

      if (!rows.length) throw new Error("هیچ نمادی استخراج نشد");

      rows.sort((a, b) => b.score - a.score);

      return {
        ok: true,
        source: "TSETMC",
        fetchedAt: new Date().toISOString(),
        count: rows.length,
        rows
      };

    } catch (error) {
      errors.push(error.message);
    }
  }

  return {
    ok: false,
    count: 0,
    rows: [],
    error: errors.join(" | "),
    note: "داده واقعی دریافت نشد؛ سیگنال ساختگی تولید نشده است."
  };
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
