// 점검(읽기 전용): 유튜브 분석 시스템 수정 반영 확인 — 현재 버전·요금 방식·하트비트·과금 시간
const { GoogleAuth } = await import("google-auth-library");
const c = await new GoogleAuth({ scopes: ["https://www.googleapis.com/auth/cloud-platform"] }).getClient();
const P = "linesquare--monitor", S = "hyundai-youtube-monitor";
const kst = (t) => new Date(Date.parse(t) + 9 * 3600e3).toISOString().slice(5, 16).replace("T", " ");
const s = (await c.request({ url: `https://run.googleapis.com/v2/projects/${P}/locations/asia-northeast3/services/${S}` })).data;
console.log(" R 서비스 갱신", kst(s.updateTime), "| 준비된 버전", s.latestReadyRevision?.split("/").pop(), "| 만든 버전", s.latestCreatedRevision?.split("/").pop(), "| 트래픽", JSON.stringify((s.trafficStatuses || []).map((t) => [t.revision || "최신", t.percent])));
console.log(" R 자원", JSON.stringify(s.template?.containers?.[0]?.resources), "| 확장", JSON.stringify(s.template?.scaling), "| 주석", JSON.stringify(s.template?.annotations || {}));
for (const cd of s.conditions || []) if (cd.state !== "CONDITION_SUCCEEDED") console.log(" R 상태", cd.type, cd.state, String(cd.message || "").slice(0, 150));
const rv = (await c.request({ url: `https://run.googleapis.com/v2/projects/${P}/locations/asia-northeast3/services/${S}/revisions?pageSize=5` })).data.revisions || [];
for (const r of rv) console.log(" R 버전", r.name.split("/").pop(), "| 만든 때", kst(r.createTime), "| 준비", (r.conditions || []).find((x) => x.type === "Ready")?.state, "| cpuIdle", r.containers?.[0]?.resources?.cpuIdle, "| 주석", JSON.stringify(r.annotations || {}).slice(0, 120));
const r = await c.request({ url: "https://logging.googleapis.com/v2/entries:list", method: "POST", data: { resourceNames: [`projects/${P}`], filter: `resource.labels.service_name="${S}" AND log_id("run.googleapis.com/requests") AND timestamp>="${new Date(Date.now() - 6 * 3600e3).toISOString()}"`, orderBy: "timestamp desc", pageSize: 1000 } });
const e = r.data.entries || [];
const hr = {}; for (const x of e) { const h = kst(x.timestamp).slice(6, 8) + "시" + (/heartbeat/.test(x.httpRequest?.requestUrl) ? "♥" : "기타"); hr[h] = (hr[h] || 0) + 1; }
console.log(" R 최근 6시간 요청(시간대별 ♥=하트비트)", Object.entries(hr).sort().map(([h, n]) => `${h}:${n}`).join(" "));
const hb = e.filter((x) => /heartbeat/.test(x.httpRequest?.requestUrl));
console.log(" R 최근 하트비트", hb.slice(0, 8).map((x) => kst(x.timestamp).slice(6)).join(" "), "| 주소", [...new Set(hb.map((x) => new URL(x.httpRequest.requestUrl).pathname))].join(","));
const q = new URLSearchParams({ filter: `metric.type="run.googleapis.com/container/billable_instance_time" AND resource.label.service_name="${S}"`, "interval.startTime": new Date(Date.now() - 12 * 3600e3).toISOString(), "interval.endTime": new Date().toISOString(), "aggregation.alignmentPeriod": "3600s", "aggregation.perSeriesAligner": "ALIGN_SUM", "aggregation.crossSeriesReducer": "REDUCE_SUM" });
const m = (await c.request({ url: `https://monitoring.googleapis.com/v3/projects/${P}/timeSeries?${q}` })).data.timeSeries || [];
console.log(" R 시간별 과금 분(최근 12시간)", (m[0]?.points || []).map((p) => `${kst(p.interval.endTime).slice(6, 8)}시:${((p.value.doubleValue ?? +p.value.int64Value) / 60).toFixed(0)}`).reverse().join(" "));
console.log(" R 끝");
