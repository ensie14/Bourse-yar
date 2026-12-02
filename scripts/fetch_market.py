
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

INFO_API = "https://cdn.tsetmc.com/api/Instrument/GetInstrumentInfo/{}"

HEADERS = {
    "User-Agent": "Mozilla/5.0",
    "Referer": "https://www.tsetmc.com/",
    "Accept": "application/json"
}

session = requests.Session()
session.headers.update(HEADERS)


def num(value):
    try:
        return float(value or 0)
    except (TypeError, ValueError):
        return 0.0


def get_json(url):
    for attempt in range(1, 6):
        try:
            response = session.get(url, timeout=30)

            if response.status_code in (429, 500, 502, 503, 504):
                raise requests.exceptions.HTTPError(
                    f"HTTP {response.status_code}"
                )

            response.raise_for_status()
            return response.json()

        except requests.exceptions.RequestException:
            if attempt == 5:
                raise
            time.sleep(attempt * 3)


def get_market_data():
    print("Connecting to TSETMC...")
    data = get_json(API)
    return data.get("marketwatch", [])


def get_real_base_volume(ins_code):
    if not ins_code:
        return 0.0

    try:
        data = get_json(INFO_API.format(ins_code))
        print("RAW INFO:", json.dumps(data, ensure_ascii=False))
info = data.get("instrumentInfo", {})

        if isinstance(info, list):
            info = info[0] if info else {}

        return num(info.get("baseVol"))

    except Exception as error:
        print("Base volume API error:", ins_code, error)
        return 0.0


def main():
    source_rows = get_market_data()

    if not isinstance(source_rows, list):
        raise Exception("Invalid marketwatch data")

    print("Source row count:", len(source_rows))

    rows = []
    excluded = 0
    missing_base = 0

    debug_symbols = {"اروند", "وبصادر", "تاصیکو"}

    for index, item in enumerate(source_rows, 1):

        yval = str(
            item.get("yVal", item.get("yval", ""))
        ).strip()

        if yval != "300":
            excluded += 1
            continue

        symbol = str(item.get("lva") or "").strip()
        name = str(item.get("lvc") or "").strip()
        ins_code = str(item.get("insCode") or "").strip()

        last = num(item.get("pdv"))
        close = num(item.get("pcl"))
        yesterday = num(item.get("py"))
        volume = num(item.get("qtj"))
        base = num(item.get("bv"))
        trades = num(item.get("ztt"))

        # Use the instrument information API when market watch
        # does not provide a valid base volume.
        if base <= 1:
            time.sleep(0.2)
            base = get_real_base_volume(ins_code)

        if symbol in debug_symbols:
            print(
                "BASE RESULT:",
                symbol,
                "insCode:", ins_code,
                "baseVolume:", base
            )

        if not symbol or last <= 0 or close <= 0 or yesterday <= 0:
            excluded += 1
            continue

        change = (close - yesterday) / yesterday * 100
        last_change = (last - yesterday) / yesterday * 100
        last_vs_close = (last - close) / close * 100

        ratio = None

        if base > 1 and volume > 0:
            calculated_ratio = volume / base

            if calculated_ratio <= 20:
                ratio = calculated_ratio

        if ratio is None:
            missing_base += 1

        score = 0
        reasons = []

        if change > 0:
            points = min(change * 5, 20)
            score += points
            reasons.append("رشد قیمت پایانی")

        if last_vs_close > 0:
            points = min(last_vs_close * 5, 15)
            score += points
            reasons.append("قدرت آخرین معامله")

        if ratio is not None and ratio >= 1:
            points = min(ratio * 8, 25)
            score += points
            reasons.append("حجم معاملات مناسب")

        if trades > 0:
            points = min(trades / 100, 15)
            score += points

            if points >= 3:
                reasons.append("تعداد معاملات مناسب")

        if change < 0:
            score -= 15
            reasons.append("افت قیمت")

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

        if index % 50 == 0:
            print(f"Processed {index}/{len(source_rows)} rows")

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
