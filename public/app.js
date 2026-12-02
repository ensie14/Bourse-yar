async function getMarketData() {
  let lastError;

  for (const url of ["/api/market", DATA_URL]) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);

      try {
        const r = await fetch(url, {
          cache: "no-store",
          signal: controller.signal
        });

        if (!r.ok) throw new Error("HTTP " + r.status);

        const d = await r.json();

        if (!d.ok || !Array.isArray(d.rows)) {
          throw new Error("پاسخ داده معتبر نیست");
        }

        return d;
      } finally {
        clearTimeout(timer);
      }
    } catch (e) {
      lastError = e;
    }
  }

  throw lastError;
}
