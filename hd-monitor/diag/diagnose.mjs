// 점검(읽기 전용): 유튜브 분석 시스템 요금 방식(요청 중만 CPU인지) · 하트비트 보내는 프로그램 전체 이름
const { GoogleAuth } = await import("google-auth-library");
const c = await new GoogleAuth({ scopes: ["https://www.googleapis.com/auth/cloud-platform"] }).getClient();
const P = "linesquare--monitor";
const s = (await c.request({ url: `https://run.googleapis.com/v2/projects/${P}/locations/asia-northeast3/services/hyundai-youtube-monitor` })).data;
console.log(" R 자원", JSON.stringify(s.template?.containers?.[0]?.resources), "| 확장", JSON.stringify(s.template?.scaling), "| 주석", JSON.stringify(s.template?.annotations || {}).slice(0, 200));
const r = await c.request({ url: "https://logging.googleapis.com/v2/entries:list", method: "POST", data: { resourceNames: [`projects/${P}`], filter: `resource.labels.service_name="hyundai-youtube-monitor" AND log_id("run.googleapis.com/requests") AND httpRequest.requestUrl:"heartbeat" AND timestamp>="${new Date(Date.now() - 864e5).toISOString()}"`, orderBy: "timestamp desc", pageSize: 1000 } });
const e = r.data.entries || [];
const ua = new Map(); for (const x of e) { const k = x.httpRequest?.userAgent || "-"; ua.set(k, (ua.get(k) || 0) + 1); }
for (const [k, n] of ua) console.log(" R 프로그램", n, "|", k.slice(0, 220));
const hr = {}; for (const x of e) { const h = new Date(Date.parse(x.timestamp) + 9 * 3600e3).toISOString().slice(11, 13); hr[h] = (hr[h] || 0) + 1; }
console.log(" R 시간대별 하트비트(최근 1000건)", Object.entries(hr).sort().map(([h, n]) => `${h}시:${n}`).join(" "));
const sz = e.map((x) => +x.httpRequest?.requestSize || 0); console.log(" R 하트비트 간격(초) 예", e.slice(0, 6).map((x, i, a) => i ? ((Date.parse(a[i - 1].timestamp) - Date.parse(x.timestamp)) / 1e3).toFixed(0) : "").join(" "));
console.log(" R 끝");
