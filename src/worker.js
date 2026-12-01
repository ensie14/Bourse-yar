
const DATA_URL = "https://raw.githubusercontent.com/ensie14/Bourse-yar/main/data/market.json";

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    const headers = {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type"
    };

    if (request.method === "OPTIONS") {
      return new Response(null, { headers });
    }

    if (url.pathname === "/api/health") {
      return json({ ok: true, app: "BourseYar" }, 200, headers);
    }

    if (url.pathname === "/api/market") {
      try {
        const response = await fetch(DATA_URL, {
          headers: { "Accept": "application/json" }
        });

        if (!response.ok) {
          throw new Error(`GitHub HTTP ${response.status}`);
        }

        const data = await response.json();

        if (!data.ok || !Array.isArray(data.rows)) {
          throw new Error("Invalid market data");
        }

        return json(data, 200, headers);

      } catch (e) {
        return json({
          ok: false,
          count: 0,
          rows: [],
          error: e.message,
          note: "داده واقعی دریافت نشد."
        }, 503, headers);
      }
    }

    return env.ASSETS.fetch(request);
  }
};

function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...extraHeaders
    }
  });
}
