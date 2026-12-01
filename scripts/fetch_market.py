
import json
import sys
import requests
from pathlib import Path
from datetime import datetime, timezone

API = (
    "https://cdn.tsetmc.com/api/ClosingPrice/GetMarketWatch"
    "?market=0&industrialGroup="
    "&paperTypes[0]=1&paperTypes[1]=2"
    "&paperTypes[2]=3&paperTypes[3]=4"
    "&paperTypes[4]=5&paperTypes[5]=6"
    "&paperTypes[6]=7&paperTypes[7]=8"
    "&paperTypes[8]=9&showTraded=false"
    "&withBestLimits=false&hEven=0&RefID=0"
)

HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36",
    "Referer": "https://www.tsetmc.com/",
    "Accept": "application/json"
}


def number(value):
    try:
        return float(value or 0)
    except (TypeError, ValueError):
        return 0.0


def get_field(item, *names):
    for name in names:
        value = item.get(name)
        if value is not None and value != "":
            return value
    return None


def main():
    print("Connecting to TSETMC...")

    response = requests.get(
        API,
        headers=HEADERS,
        timeout=45
    )

    print("HTTP STATUS:", response.status_code)
    response.raise_for_status()

    data = response.json()

    print("RESPONSE KEYS:", list(data.keys()))

    source_rows = data.get("marketwatch")

    if isinstance(source_rows, dict):
        print("MARKETWATCH KEYS:", list(source_rows.keys()))
        source_rows = (
            source_rows.get("marketwatch")
            or source_rows.get("data")
            or source_rows.get("items")
        )

    if not isinstance(source_rows, list):
        print("INVALID MARKETWATCH STRUCTURE:")
        print(json.dumps(data, ensure_ascii=False)[:4000])
        raise Exception("ساختار marketwatch معتبر نیست")

    print("SOURCE ROW COUNT:", len(source_rows))

    if source_rows:
        print(
            "FIRST ROW SAMPLE:",
            json.dumps(source_rows[0], ensure_ascii=False)[:4000]
        )

    rows = []

    for item in source_rows:
        if not isinstance(item, dict):
            continue

        symbol = str(get_field(
            item, "lVal18AFC", "lVal18", "symbol"
        ) or "").strip()

        name = str(get_field(
            item, "lVal30", "name"
        ) or "")

        last = number(get_field(
            item, "pDrCotVal", "pl", "last"
        ))

        close = number(get_field(
            item, "pClosing", "pc", "close"
        ))

        yesterday = number(get_field(
            item, "priceYesterday", "py", "yesterday"
        ))

        volume = number(get_field(
            item, "qTotTran5J", "tvol", "volume"
        ))

        base = number(get_field(
            item, "baseVol", "bvol", "baseVolume"
        ))

        trades = number(get_field(
            item, "zTotTran", "tno", "trades"
        ))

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
            "name": name,
            "last": last,
            "close": close,
            "yesterday": yesterday,
            "changePct": round(change, 3),
            "lastChangePct": round(last_change, 3),
            "volume": volume,
            "baseVolume": base,
            "volumeRatio": round(ratio, 3),
            "trades": int(trades),
            "score": max(0, min(100, score)),
            "reasons": reasons
        })

    print("VALID SYMBOL COUNT:", len(rows))

    if not rows:
        raise Exception(
            "نمادی استخراج نشد. لطفاً RESPONSE KEYS و FIRST ROW SAMPLE را بررسی کنید."
        )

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

    print("SUCCESS: Saved", len(rows), "symbols")


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        print("FINAL ERROR:", str(error))
        sys.exit(1)
