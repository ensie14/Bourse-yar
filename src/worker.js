
const DATA_URL = "https://raw.githubusercontent.com/ensie14/Bourse-yar/main/data/market.json";

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/health") {
      return json({ ok: true, app: "BourseYar" });
    }

    if (url.pathname === "/api/market") {
      try {
        const response = await fetch(DATA_URL);
        if (!response.ok) throw new Error("Market data file not ready");

        const data = await response.json();
        if (!data.ok || !Array.isArray(data.rows) || !data.rows.length) {
          throw new Error("Invalid market data");
        }

        return json(data);
      } catch (e) {
        return json({
          ok: false,
          count: 0,
          rows: [],
          error: e.message,
          note: "داده واقعی دریافت نشد."
        }, 503);
      }
    }

    return env.ASSETS.fetch(request);
  }
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    }
  });
}
