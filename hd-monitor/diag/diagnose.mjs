// 점검(읽기 전용): 유튜브 분석 시스템(hyundai-youtube-monitor)에 들어오는 요청은 누가 보내나 — 최근 요청 로그 집계
const { GoogleAuth } = await import("google-auth-library");
const c = await new GoogleAuth({ scopes: ["https://www.googleapis.com/auth/cloud-platform"] }).getClient();
const P = "linesquare--monitor";
const since = new Date(Date.now() - 6 * 3600e3).toISOString();
const rows = [];
let token = "";
for (let i = 0; i < 6; i++) {
  const r = await c.request({ url: "https://logging.googleapis.com/v2/entries:list", method: "POST", data: { resourceNames: [`projects/${P}`], filter: `resource.type="cloud_run_revision" AND resource.labels.service_name="hyundai-youtube-monitor" AND log_id("run.googleapis.com/requests") AND timestamp>="${since}"`, orderBy: "timestamp desc", pageSize: 1000, ...(token ? { pageToken: token } : {}) } });
  rows.push(...(r.data.entries || []));
  token = r.data.nextPageToken; if (!token) break;
}
console.log(" R 요청 로그", rows.length, "건 (최근 6시간 중)", rows.length ? `${rows.at(-1).timestamp} ~ ${rows[0].timestamp}` : "");
const cnt = (f) => { const m = new Map(); for (const e of rows) { const k = f(e); m.set(k, (m.get(k) || 0) + 1); } return [...m].sort((a, b) => b[1] - a[1]).slice(0, 15); };
const h = (e) => e.httpRequest || {};
const path = (e) => { try { const u = new URL(h(e).requestUrl); return `${h(e).requestMethod} ${u.pathname.replace(/[0-9a-f-]{16,}|\d{4,}/gi, "#")}`; } catch { return "?"; } };
for (const [k, n] of cnt(path)) console.log(" R 주소", n, "|", k);
for (const [k, n] of cnt((e) => String(h(e).userAgent || "-").slice(0, 80))) console.log(" R 보낸 프로그램", n, "|", k);
for (const [k, n] of cnt((e) => String(h(e).remoteIp || "-").replace(/\.\d+$/, ".x"))) console.log(" R 보낸 곳 IP", n, "|", k);
for (const [k, n] of cnt((e) => String(h(e).referer || "-").slice(0, 60))) console.log(" R 출처", n, "|", k);
for (const [k, n] of cnt((e) => h(e).status)) console.log(" R 응답 코드", n, "|", k);
const lat = rows.map((e) => parseFloat(h(e).latency) || 0).sort((a, b) => a - b);
if (lat.length) console.log(" R 처리 시간(초) 중간", lat[Math.floor(lat.length / 2)].toFixed(2), "| 90%", lat[Math.floor(lat.length * 0.9)].toFixed(2), "| 최대", lat.at(-1).toFixed(1), "| 합계(시간)", (lat.reduce((a, b) => a + b, 0) / 3600).toFixed(2));
// 주소별 처리 시간 합계 (요금을 만드는 쪽)
const m = new Map(); for (const e of rows) { const k = path(e); m.set(k, (m.get(k) || 0) + (parseFloat(h(e).latency) || 0)); }
for (const [k, s] of [...m].sort((a, b) => b[1] - a[1]).slice(0, 8)) console.log(" R 처리시간 합", (s / 60).toFixed(1), "분 |", k);
// 이 시스템을 부르는 예약 작업
try {
  const r = await c.request({ url: `https://cloudscheduler.googleapis.com/v1/projects/${P}/locations/asia-northeast3/jobs?pageSize=200` });
  for (const j of r.data.jobs || []) { const u = j.httpTarget?.uri || ""; if (!/youtube-monitor|gate115|run\.app/.test(u) || /cloudfunctions|hdmon/.test(j.name) && !/youtube/.test(u)) continue; console.log(" R 예약작업", j.name.split("/").pop(), "|", j.schedule, "|", j.state, "|", u.replace(/https:\/\/[^/]+/, "…")); }
} catch (e) { console.log(" R 오류 예약작업", String(e.response?.data?.error?.message || e.message).slice(0, 120)); }
console.log(" R 끝");
