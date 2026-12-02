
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
    "User-Agent": "Mozilla/5.0",
    "Referer": "https://www.tsetmc.com/",
    "Accept": "application/json"
}


def num(value):
    try:
        return float(value or 0)
    except (TypeError, ValueError):
        return 0.0


def main():
    print("Connecting to TSETMC...")

    response = requests.get(API, headers=HEADERS, timeout=45)
    response.raise_for_status()

    data = response.json()
    source_rows = data.get("marketwatch", [])

    if not isinstance(source_rows, list):
        raise Exception("Invalid marketwatch data")

    print("Received rows:", len(source_rows))

    rows = []
    excluded = 0
    missing_base = 0

    for item in source_rows:

        # Ordinary shares
        if str(item.get("yVal") or "").strip() != "300":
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

        if not symbol or min(last, close, yesterday) <= 0:
            excluded += 1
            continue

        change = (close - yesterday) / yesterday * 100
        last_vs_close = (last - close) / close * 100

        # Volume / Base Volume
        ratio = None

        if base > 0 and volume > 0:
            calculated_ratio = volume / base

            if calculated_ratio <= 20:
                ratio = calculated_ratio

        if ratio is None:
            missing_base += 1

        # Preliminary screening score
        score = 0
        reasons = []

        # Closing price growth
        if 0 < change < 4.5:
            points = min(change / 3, 1) * 25
            score += points

            if points >= 5:
                reasons.append("رشد قیمت پایانی")

        # Last price strength
        if last_vs_close > 0:
            points = min(last_vs_close / 1, 1) * 20
            score += points

            if points >= 5:
                reasons.append("آخرین معامله بالاتر از پایانی")

        # Volume relative to base volume
        if ratio is not None and ratio >= 1:
            points = min((ratio - 1) / 4, 1) * 30
            score += points

            if points >= 5:
                reasons.append("حجم بالاتر از مبنا")

        # Number of trades
        if trades >= 10:
            points = min(trades / 200, 1) * 15
            score += points

            if points >= 3:
                reasons.append("تعداد معاملات مناسب")

        # Negative conditions
        if change < 0:
            score -= 20
            reasons.append("قیمت پایانی منفی")

        if change >= 4.5:
            score -= 15
            reasons.append("نزدیک سقف رشد روزانه")

        if last_vs_close < -0.5:
            score -= 10
            reasons.append("آخرین معامله ضعیف‌تر از پایانی")

        if trades < 10:
            score -= 10
            reasons.append("تعداد معاملات بسیار کم")

        score = round(max(0, min(100, score)), 1)

        rows.append({
            "symbol": symbol,
            "name": name,
            "last": last,
            "close": close,
            "yesterday": yesterday,
            "changePct": round(change, 3),
            "lastChangePct": round(
                (last - yesterday) / yesterday * 100, 3
            ),
            "volume": volume,
            "baseVolume": base,
            "volumeRatio": round(ratio, 3) if ratio is not None else 0,
            "trades": int(trades),
            "score": score,
            "reasons": reasons
        })

    print("Excluded symbols:", excluded)
    print("Valid ordinary shares:", len(rows))
    print("Missing or invalid base volume:", missing_base)

    if not rows:
        raise Exception("No valid ordinary shares extracted")

    rows.sort(
        key=lambda x: (x["score"], x["changePct"]),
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

    print("SUCCESS:", len(rows), "ordinary shares saved")


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        print("ERROR:", str(error))
        sys.exit(1)
