
import json
import requests
from pathlib import Path
from datetime import datetime, timezone

API = "https://cdn.tsetmc.com/api/ClosingPrice/GetMarketWatch?market=0&industrialGroup=&paperTypes%5B0%5D=1&paperTypes%5B1%5D=2&paperTypes%5B2%5D=3&paperTypes%5B3%5D=4&paperTypes%5B4%5D=5&paperTypes%5B5%5D=6&paperTypes%5B6%5D=7&paperTypes%5B7%5D=8&paperTypes%5B8%5D=9&showTraded=false&withBestLimits=false&hEven=0&RefID=0"

headers = {
    "User-Agent": "Mozilla/5.0",
    "Referer": "https://www.tsetmc.com/",
    "Accept": "application/json"
}

response = requests.get(API, headers=headers, timeout=45)
response.raise_for_status()
data = response.json()

source_rows = data.get("marketwatch")
print("API KEYS:", list(data.keys()))
print("SAMPLE:", json.dumps(source_rows[0] if source_rows else data, ensure_ascii=False)[:3000])
if not isinstance(source_rows, list) or not source_rows:
    raise Exception("داده بازار دریافت نشد یا ساختار پاسخ تغییر کرده است")

rows = []

for item in source_rows:
    try:
        symbol = str(item.get("lVal18AFC") or "").strip()
        last = float(item.get("pDrCotVal") or 0)
        close = float(item.get("pClosing") or 0)
        yesterday = float(item.get("priceYesterday") or 0)
        volume = float(item.get("qTotTran5J") or 0)
        base = float(item.get("baseVol") or 0)
        trades = int(item.get("zTotTran") or 0)

        if not symbol or last <= 0 or yesterday <= 0:
            continue

        change = (close - yesterday) / yesterday * 100
        last_change = (last - yesterday) / yesterday * 100
        ratio = volume / base if base > 0 else 0

        score = 0
        reasons = []

        if 0 < change < 5:
            score += 25
            reasons.append("بازده مثبت")

        if last_change > change:
            score += 15
            reasons.append("آخرین قیمت بالاتر از پایانی")

        if ratio >= 1.5:
            score += 25
            reasons.append("حجم بالا")
        elif ratio >= 1:
            score += 12
            reasons.append("حجم مناسب")

        if trades > 100:
            score += 10
            reasons.append("تعداد معاملات مناسب")

        if change >= 5:
            score -= 15
        if change < 0:
            score -= 30

        rows.append({
            "symbol": symbol,
            "name": str(item.get("lVal30") or ""),
            "last": last,
            "close": close,
            "yesterday": yesterday,
            "changePct": round(change, 3),
            "lastChangePct": round(last_change, 3),
            "volume": volume,
            "baseVolume": base,
            "volumeRatio": round(ratio, 3),
            "trades": trades,
            "score": max(0, min(100, score)),
            "reasons": reasons
        })

    except (ValueError, TypeError):
        continue

if not rows:
    raise Exception("هیچ نماد معتبری استخراج نشد")

rows.sort(key=lambda x: x["score"], reverse=True)

result = {
    "ok": True,
    "source": "TSETMC via GitHub Actions",
    "fetchedAt": datetime.now(timezone.utc).isoformat(),
    "count": len(rows),
    "rows": rows
}

Path("data").mkdir(exist_ok=True)
Path("data/market.json").write_text(
    json.dumps(result, ensure_ascii=False),
    encoding="utf-8"
)

print("Symbols saved:", len(rows))
