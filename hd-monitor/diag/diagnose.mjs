// 점검(읽기 전용): 유튜브 분석 시스템(hyundai-youtube-monitor) 서버 설정·7일 실행 시간 → 메모리 올릴 때 비용 추정용
import { GoogleAuth } from "google-auth-library";
const c = await new GoogleAuth({ scopes: ["https://www.googleapis.com/auth/cloud-platform"] }).getClient();
const P = "projects/linesquare--monitor";
try {
  const s = await c.request({ url: `https://run.googleapis.com/v2/${P}/locations/-/services` });
  for (const v of s.data.services || []) if (/youtube/i.test(v.name)) {
    const ct = v.template?.containers?.[0] || {};
    console.log(" R 서비스", v.name.split("/").slice(-3).join("/"), "| 자원", JSON.stringify(ct.resources), "| 최소·최대", JSON.stringify(v.template?.scaling), "| 동시", v.template?.maxInstanceRequestConcurrency, "| 시간한도", v.template?.timeout, "| 세대", v.template?.executionEnvironment);
  }
} catch (e) { console.log(" R 서비스 못 읽음", String(e.message).slice(0, 150)); }
try {
  const cf = await c.request({ url: `https://cloudfunctions.googleapis.com/v2/${P}/locations/-/functions` });
  for (const f of cf.data.functions || []) if (/youtube/i.test(f.name)) console.log(" R 함수", f.name.split("/").slice(-3).join("/"), "| 메모리", f.serviceConfig?.availableMemory, "| CPU", f.serviceConfig?.availableCpu, "| 시간한도", f.serviceConfig?.timeoutSeconds, "| 최소", f.serviceConfig?.minInstanceCount, "| 최대", f.serviceConfig?.maxInstanceCount, "| 일정", f.eventTrigger ? "이벤트" : "HTTP");
} catch (e) { console.log(" R 함수 못 읽음", String(e.message).slice(0, 150)); }
// 7일 요청 기록: 건수·총 실행 시간(초)
const SINCE = new Date(Date.now() - 7 * 864e5).toISOString();
let tok = "", n = 0, sec = 0, mx = 0; const byDay = {};
for (let i = 0; i < 20; i++) {
  const r = await c.request({ url: "https://logging.googleapis.com/v2/entries:list", method: "POST", data: { resourceNames: [P], filter: `timestamp>="${SINCE}" AND resource.labels.service_name="hyundai-youtube-monitor" AND httpRequest.latency:*`, pageSize: 1000, pageToken: tok || undefined } });
  for (const e of r.data.entries || []) { const l = parseFloat(String(e.httpRequest?.latency || "0").replace("s", "")) || 0; n++; sec += l; mx = Math.max(mx, l); const d = new Date(+new Date(e.timestamp) + 9 * 3600e3).toISOString().slice(5, 10); byDay[d] = (byDay[d] || 0) + l; }
  tok = r.data.nextPageToken; if (!tok) break;
}
console.log(" R 7일 요청", n, "건 | 총 실행", Math.round(sec), "초 | 최장", Math.round(mx), "초 | 날짜별 초", JSON.stringify(Object.fromEntries(Object.entries(byDay).map(([k, v]) => [k, Math.round(v)]))));
