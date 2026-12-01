const BASE = "https://cdn.tsetmc.com/api";
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36";

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/health") return json({ok:true, app:"BourseYar", time:new Date().toISOString()});
    if (url.pathname === "/api/market") {
      const data = await getMarket();
      return json(data, data.ok ? 200 : 503, {"Cache-Control":"no-store"});
    }
    if (url.pathname.startsWith("/api/")) return json({ok:false,error:"مسیر API پیدا نشد."},404);
    return env.ASSETS.fetch(request);
  }
};

async function getMarket(){
  const endpoint = `${BASE}/ClosingPrice/GetMarketWatch?market=0&industrialGroup=&paperTypes%5B0%5D=1&paperTypes%5B1%5D=2&paperTypes%5B2%5D=3&paperTypes%5B3%5D=4&paperTypes%5B4%5D=5&paperTypes%5B5%5D=6&paperTypes%5B6%5D=7&paperTypes%5B7%5D=8&paperTypes%5B8%5D=9&showTraded=true&withBestLimits=false&hEven=0&RefID=0`;
  try {
    const res = await fetch(endpoint,{headers:{"User-Agent":UA,"Accept":"application/json"},signal:AbortSignal.timeout(12000)});
    if(!res.ok) throw new Error(`TSETMC HTTP ${res.status}`);
    const body = await res.json();
    const raw = body.marketwatch || body.marketWatch || body;
    if(!Array.isArray(raw) || !raw.length) throw new Error("پاسخ دیده‌بان خالی است یا ساختارش تغییر کرده.");
    const rows = raw.map(normalize).filter(x=>x.symbol && x.last>0);
    if(!rows.length) throw new Error("داده دریافت شد اما نماد قابل‌استفاده پیدا نشد.");
    const signals = rows.map(score).sort((a,b)=>b.score-a.score);
    return {ok:true, source:"TSETMC CDN (غیررسمی)", fetchedAt:new Date().toISOString(), count:rows.length, rows:signals};
  } catch(e) {
    return {ok:false,source:"TSETMC",count:0,rows:[],error:String(e.message||e),note:"هیچ داده یا سیگنال ساختگی جایگزین نشده است."};
  }
}
function n(v){const x=Number(v);return Number.isFinite(x)?x:0}
function normalize(r){
  const last=n(r.pDrCotVal ?? r.pl ?? r.lastPrice);
  const close=n(r.pClosing ?? r.pc ?? r.closePrice);
  const yesterday=n(r.priceYesterday ?? r.py ?? r.yesterdayPrice);
  const volume=n(r.qTotTran5J ?? r.volume ?? r.qTotTran);
  const base=n(r.baseVol ?? r.baseVolume);
  return {
    symbol:String(r.lVal18AFC ?? r.symbol ?? r.instrumentName ?? "").trim(),
    name:String(r.lVal30 ?? r.name ?? "").trim(),
    insCode:String(r.insCode ?? ""),
    last, close, yesterday,
    changePct:yesterday>0?((close-yesterday)/yesterday)*100:0,
    lastChangePct:yesterday>0?((last-yesterday)/yesterday)*100:0,
    volume, baseVolume:base,
    volumeRatio:base>0?volume/base:0,
    trades:n(r.zTotTran ?? r.tradeCount),
    value:n(r.qTotCap ?? r.value),
    low:n(r.priceMin ?? r.pmin), high:n(r.priceMax ?? r.pmax),
    market:String(r.flowTitle ?? "")
  };
}
function score(x){
  let s=0, reasons=[];
  if(x.changePct>0 && x.changePct<5){s+=25; reasons.push("بازده مثبت روزانه")}
  if(x.lastChangePct>x.changePct){s+=15; reasons.push("قیمت آخر بالاتر از پایانی")}
  if(x.volumeRatio>=1.5){s+=25; reasons.push("حجم بالاتر از حجم مبنا")}
  else if(x.volumeRatio>=1){s+=12; reasons.push("حجم مناسب")}
  if(x.trades>100){s+=10; reasons.push("تعداد معاملات مناسب")}
  if(x.changePct>=5){s-=15; reasons.push("رشد نزدیک سقف روزانه")}
  if(x.changePct<0){s-=30; reasons.push("بازده منفی")}
  return {...x,score:Math.max(0,Math.min(100,s)),reasons};
}
function json(data,status=200,headers={}){return new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json; charset=utf-8",...headers}})}
