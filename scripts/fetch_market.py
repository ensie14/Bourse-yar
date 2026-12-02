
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

    print("Source row count:", len(source_rows))

    rows = []
    excluded = 0
    missing_base = 0

    for item in source_rows:

        yval = str(
            item.get("yVal", item.get("yval", ""))
        ).strip()

        # Ordinary shares only
        if yval != "300":
            excluded += 1
            continue

        symbol = str(item.get("lva") or "").strip()
        name = str(item.get("lvc") or "").strip()

        last = num(item.get("pdv"))
        close = num(item.get("pcl"))
        yesterday = num(item.get("py"))
        volume = num(item.get("qtj"))
        base = num(item.get("bv"))
        trades = num(item.get("ztt"))

        if not symbol or last <= 0 or close <= 0 or yesterday <= 0:
            excluded += 1
            continue

        change = (close - yesterday) / yesterday * 100
        last_change = (last - yesterday) / yesterday * 100
        last_vs_close = (last - close) / close * 100

        if base > 0 and volume > 0:
            ratio = volume / base
            if ratio > 20:
                ratio = None
        else:
            ratio = None

        if ratio is None:
            missing_base += 1

        score = 0
        reasons = []

        # Closing price growth: maximum 20
        if change > 0:
            points = min(change * 5, 20)
            score += points
            reasons.append("رشد قیمت پایانی")

        # Last price strength: maximum 15
        if last_vs_close > 0:
            points = min(last_vs_close * 5, 15)
            score += points
            reasons.append("قدرت آخرین معامله")

        # Volume/base volume: maximum 25
        if ratio is not None:
            if ratio >= 1:
                points = min(ratio * 8, 25)
                score += points
                reasons.append("حجم معاملات مناسب")

        # Number of trades: maximum 15
        if trades > 0:
            points = min(trades / 100, 15)
            score += points
            if points >= 3:
                reasons.append("تعداد معاملات مناسب")

        # Negative daily performance penalty
        if change < 0:
            score -= 15
            reasons.append("افت قیمت")

        # Avoid chasing very high daily growth
        if change >= 4.5:
            score -= 15
            reasons.append("رشد زیاد روزانه")

        score = max(0, min(100, round(score, 1)))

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
            "volumeRatio": round(ratio, 3) if ratio is not None else 0,
            "trades": int(trades),
            "score": score,
            "reasons": reasons
        })

    rows.sort(
        key=lambda x: x["score"],
        reverse=True
    )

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

    print("Excluded symbols:", excluded)
    print("Valid ordinary shares:", len(rows))
    print("Missing or invalid base volume:", missing_base)
    print("SUCCESS")


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        print("ERROR:", str(error))
        sys.exit(1)
