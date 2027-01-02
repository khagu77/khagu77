// 점검(읽기 전용): 유튜브 분석 시스템 재배포 반영 확인
const { GoogleAuth } = await import("google-auth-library");
const c = await new GoogleAuth({ scopes: ["https://www.googleapis.com/auth/cloud-platform"] }).getClient();
const P = "linesquare--monitor", S = "hyundai-youtube-monitor";
const kst = (t) => new Date(Date.parse(t) + 9 * 3600e3).toISOString().slice(5, 16).replace("T", " ");
const s = (await c.request({ url: `https://run.googleapis.com/v2/projects/${P}/locations/asia-northeast3/services/${S}` })).data;
console.log(" R 서비스 갱신", kst(s.updateTime), "| 준비된 버전", s.latestReadyRevision?.split("/").pop(), "| 만든 버전", s.latestCreatedRevision?.split("/").pop(), "| 트래픽 100%", (s.trafficStatuses || []).filter((t) => t.percent).map((t) => `${t.revision || t.type}:${t.percent}`).join(","));
for (const cd of s.conditions || []) if (cd.state !== "CONDITION_SUCCEEDED") console.log(" R 상태", cd.type, cd.state, String(cd.message || "").slice(0, 150));
const rv = (await c.request({ url: `https://run.googleapis.com/v2/projects/${P}/locations/asia-northeast3/services/${S}/revisions?pageSize=4` })).data.revisions || [];
for (const r of rv) console.log(" R 버전", r.name.split("/").pop(), "| 만든 때", kst(r.createTime), "| 준비", (r.conditions || []).find((x) => x.type === "Ready")?.state, "| 자원", JSON.stringify(r.containers?.[0]?.resources), "| 주석", JSON.stringify(r.annotations || {}).slice(0, 200));
const since = new Date(Date.now() - 2 * 3600e3).toISOString();
const r = await c.request({ url: "https://logging.googleapis.com/v2/entries:list", method: "POST", data: { resourceNames: [`projects/${P}`], filter: `resource.labels.service_name="${S}" AND log_id("run.googleapis.com/requests") AND httpRequest.requestUrl:"heartbeat" AND timestamp>="${since}"`, orderBy: "timestamp desc", pageSize: 1000 } });
const e = r.data.entries || [];
const mm = {}; for (const x of e) { const k = kst(x.timestamp).slice(6) .slice(0, 4) + "0"; mm[k] = (mm[k] || 0) + 1; }
console.log(" R 하트비트(10분 단위, 최근 2시간)", Object.entries(mm).sort().map(([k, n]) => `${k}:${n}`).join(" "));
const byRev = {}; for (const x of e) { const k = x.resource.labels.revision_name.replace(S + "-", "") + " " + new URL(x.httpRequest.requestUrl).pathname.replace(/[0-9a-f]{20,}/, "#"); byRev[k] = (byRev[k] || 0) + 1; }
console.log(" R 하트비트 버전·주소별", JSON.stringify(byRev));
const er = await c.request({ url: "https://logging.googleapis.com/v2/entries:list", method: "POST", data: { resourceNames: [`projects/${P}`], filter: `resource.labels.service_name="${S}" AND severity>=ERROR AND timestamp>="${since}"`, orderBy: "timestamp desc", pageSize: 10 } });
for (const x of er.data.entries || []) console.log(" R 오류", kst(x.timestamp), x.resource.labels.revision_name, "|", String(x.textPayload || JSON.stringify(x.jsonPayload || x.protoPayload?.status || "")).split("\n").slice(-2).join(" ").slice(0, 200));
const q = new URLSearchParams({ filter: `metric.type="run.googleapis.com/container/billable_instance_time" AND resource.label.service_name="${S}"`, "interval.startTime": new Date(Date.now() - 4 * 3600e3).toISOString(), "interval.endTime": new Date().toISOString(), "aggregation.alignmentPeriod": "600s", "aggregation.perSeriesAligner": "ALIGN_SUM", "aggregation.crossSeriesReducer": "REDUCE_SUM" });
const m = (await c.request({ url: `https://monitoring.googleapis.com/v3/projects/${P}/timeSeries?${q}` })).data.timeSeries || [];
console.log(" R 10분별 과금 분(최근 4시간)", (m[0]?.points || []).map((p) => `${kst(p.interval.endTime).slice(6)}:${((p.value.doubleValue ?? +p.value.int64Value) / 60).toFixed(1)}`).reverse().join(" "));
console.log(" R 끝");
