
import json
import sys
import time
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
    "User-Agent": "Mozilla/5.0",
    "Referer": "https://www.tsetmc.com/",
    "Accept": "application/json"
}

def num(value):
    try:
        return float(value or 0)
    except (TypeError, ValueError):
        return 0.0


def get_market_data():
    retry_statuses = (429, 500, 502, 503, 504)

    for attempt in range(1, 6):
        try:
            print(f"Connecting to TSETMC... Attempt {attempt}/5")

            response = requests.get(
                API,
                headers=HEADERS,
                timeout=45
            )

            if response.status_code in retry_statuses:
                raise requests.exceptions.HTTPError(
                    f"HTTP {response.status_code}"
                )

            response.raise_for_status()
            return response.json()

        except requests.exceptions.RequestException as error:
            print("Connection error:", error)

            if attempt == 5:
                raise

            wait = attempt * 5
            print(f"Retrying in {wait} seconds...")
            time.sleep(wait)


def main():
    data = get_market_data()

    source_rows = data.get("marketwatch", [])

    if not isinstance(source_rows, list):
        raise Exception("Invalid marketwatch data")

    print("Received rows:", len(source_rows))

    rows = []

    for item in source_rows:
        symbol = str(item.get("lva") or "").strip()
        name = str(item.get("lvc") or "").strip()

        last = num(item.get("pdv"))
        close = num(item.get("pcl"))
        yesterday = num(item.get("py"))
        volume = num(item.get("qtj"))
        base = num(item.get("bv"))
        trades = num(item.get("ztt"))

        if not symbol or last <= 0 or close <= 0 or yesterday <= 0:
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

    print("Valid symbols:", len(rows))

    if not rows:
        raise Exception("No valid symbols extracted")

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

    print("SUCCESS:", len(rows), "symbols saved")


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        print("ERROR:", str(error))
        sys.exit(1)
