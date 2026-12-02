import json
import sys
import time
from pathlib import Path
from datetime import datetime, timezone
from zoneinfo import ZoneInfo

import requests

BASE = "https://cdn.tsetmc.com/api/ClosingPrice/GetClosingPriceDailyList"
HEADERS = {
    "User-Agent": "Mozilla/5.0",
    "Referer": "https://www.tsetmc.com/",
    "Accept": "application/json"
}
HISTORY_DAYS = 30
KEEP_DAYS = 25
PAUSE_SECONDS = 0.15


def load_json(path, default):
    try:
        return json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return default


def fetch_history(session, ins_code):
    url = f"{BASE}/{ins_code}/{HISTORY_DAYS}"
    last_error = None

    for attempt in range(1, 4):
        try:
            response = session.get(url, headers=HEADERS, timeout=25)
            response.raise_for_status()
            payload = response.json()
            rows = payload.get("closingPriceDaily")

            if not isinstance(rows, list):
                raise ValueError("Missing closingPriceDaily list")

            cleaned = []
            for item in rows:
                date = str(item.get("dEven") or "").strip()
                close = float(item.get("pClosing") or 0)
                volume = float(item.get("qTotTran5J") or 0)

                if len(date) != 8 or close <= 0:
                    continue

                cleaned.append({
                    "date": date,
                    "open": float(item.get("priceFirst") or 0),
                    "high": float(item.get("priceMax") or 0),
                    "low": float(item.get("priceMin") or 0),
                    "close": close,
                    "last": float(item.get("pDrCotVal") or 0),
                    "yesterday": float(item.get("priceYesterday") or 0),
                    "volume": volume,
                    "trades": int(float(item.get("zTotTran") or 0))
                })

            cleaned.sort(key=lambda x: x["date"], reverse=True)
            return cleaned[:KEEP_DAYS]

        except (requests.RequestException, ValueError, TypeError) as error:
            last_error = error
            if attempt < 3:
                time.sleep(attempt * 2)

    raise RuntimeError(f"{ins_code}: {last_error}")


def average(values):
    return round(sum(values) / len(values), 2) if values else None


def main():
    market = load_json("data/market.json", {})
    rows = market.get("rows", [])

    if not market.get("ok") or not rows:
        raise RuntimeError("market.json is missing or has no rows")

    old = load_json("data/history.json", {"summary": {}, "history": {}})
    old_summary = old.get("summary", {})
    old_history = old.get("history", {})

    today_tehran = datetime.now(ZoneInfo("Asia/Tehran")).strftime("%Y%m%d")
    summary = {}
    histories = {}
    errors = []
    successful = 0

    with requests.Session() as session:
        for index, stock in enumerate(rows, start=1):
            code = str(stock.get("insCode") or "").strip()
            if not code:
                continue

            try:
                daily = fetch_history(session, code)
                if len(daily) < 6:
                    raise RuntimeError("Not enough daily records")

                # Exclude today's possibly incomplete candle.
                completed = [item for item in daily if item["date"] < today_tehran]
                volumes = [item["volume"] for item in completed if item["volume"] > 0]

                if len(volumes) < 5:
                    raise RuntimeError("Not enough completed volume records")

                avg5 = average(volumes[:5])
                avg20 = average(volumes[:20])

                summary[code] = {
                    "symbol": stock.get("symbol", ""),
                    "avgVol5": avg5,
                    "avgVol20": avg20,
                    "historyDays": len(completed),
                    "latestHistoryDate": completed[0]["date"] if completed else None
                }
                histories[code] = daily
                successful += 1

            except Exception as error:
                errors.append(f"{code}: {error}")
                # Keep the last known valid history for this instrument.
                if code in old_summary:
                    summary[code] = old_summary[code]
                if code in old_history:
                    histories[code] = old_history[code]

            if index % 25 == 0:
                print(f"Processed {index}/{len(rows)} instruments; success={successful}")
            time.sleep(PAUSE_SECONDS)

    if successful < max(10, int(len(rows) * 0.50)):
        raise RuntimeError(
            f"Only {successful}/{len(rows)} histories succeeded; refusing to publish"
        )

    result = {
        "ok": True,
        "source": "TSETMC GetClosingPriceDailyList",
        "updatedAt": datetime.now(timezone.utc).isoformat(),
        "marketFetchedAt": market.get("fetchedAt"),
        "count": len(summary),
        "successfulThisRun": successful,
        "failedThisRun": len(errors),
        "summary": summary,
        "history": histories
    }

    Path("data").mkdir(exist_ok=True)
    Path("data/history.json").write_text(
        json.dumps(result, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8"
    )

    print(f"History records saved for {len(summary)} instruments")
    print(f"Successful this run: {successful}; failed: {len(errors)}")
    if errors:
        print("First errors:", errors[:10])
    print("SUCCESS")


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        print("ERROR:", str(error))
        sys.exit(1)
