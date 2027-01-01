// 점검(읽기 전용): 구글 클라우드 비용 원인 — 지난 31일 서비스별 사용량 (Monitoring API)
const { GoogleAuth } = await import("google-auth-library");
const c = await new GoogleAuth({ scopes: ["https://www.googleapis.com/auth/cloud-platform"] }).getClient();
const P = "linesquare--monitor";
const end = new Date(), start = new Date(Date.now() - 31 * 864e5);
const day = (t) => new Date(Date.parse(t) + 9 * 3600e3).toISOString().slice(5, 10);
async function ts(metric, group, extra = "") {
  try {
    const q = new URLSearchParams({ filter: `metric.type="${metric}"${extra}`, "interval.startTime": start.toISOString(), "interval.endTime": end.toISOString(), "aggregation.alignmentPeriod": "86400s", "aggregation.perSeriesAligner": "ALIGN_SUM", "aggregation.crossSeriesReducer": "REDUCE_SUM", "aggregation.groupByFields": group });
    const r = await c.request({ url: `https://monitoring.googleapis.com/v3/projects/${P}/timeSeries?${q}` });
    return r.data.timeSeries || [];
  } catch (e) { console.log(" R 오류", metric, String(e.response?.data?.error?.message || e.message).slice(0, 150)); return []; }
}
const val = (p) => Number(p.value.int64Value ?? p.value.doubleValue ?? 0);
function show(name, series, unit = 1, fmt = (v) => v.toFixed(0)) {
  const rows = series.map((s) => { const lab = Object.values({ ...s.resource.labels, ...s.metric.labels }).filter((x) => x && x !== P).join("/") || "-"; const pts = s.points.map((p) => [day(p.interval.endTime), val(p) / unit]); return { lab, tot: pts.reduce((a, b) => a + b[1], 0), pts }; }).sort((a, b) => b.tot - a.tot);
  for (const r of rows.slice(0, 12)) console.log(" R", name, "|", r.lab, "| 31일", fmt(r.tot), "| 최근7일", r.pts.slice(0, 7).map(([d, v]) => `${d}:${fmt(v)}`).join(" "), "| 최대", (() => { const m = [...r.pts].sort((a, b) => b[1] - a[1])[0]; return m ? `${m[0]}:${fmt(m[1])}` : ""; })());
}
show("Run 과금 인스턴스 시간(h)", await ts("run.googleapis.com/container/billable_instance_time", "resource.label.service_name"), 3600, (v) => v.toFixed(1));
show("Run 요청 수", await ts("run.googleapis.com/request_count", "resource.label.service_name"));
show("Run 보낸 데이터(GB)", await ts("run.googleapis.com/container/network/sent_bytes_count", "resource.label.service_name"), 1e9, (v) => v.toFixed(2));
show("Firestore 읽기", await ts("firestore.googleapis.com/document/read_count", "resource.label.database_id"));
show("Firestore 쓰기", await ts("firestore.googleapis.com/document/write_count", "resource.label.database_id"));
show("Firestore 삭제", await ts("firestore.googleapis.com/document/delete_count", "resource.label.database_id"));
show("API 호출", await ts("serviceruntime.googleapis.com/api/request_count", "resource.label.service", ' AND resource.type="consumed_api"'));
show("로그 수집(GB)", await ts("logging.googleapis.com/billing/bytes_ingested", "resource.type"), 1e9, (v) => v.toFixed(2));
// 서비스 설정 (CPU·메모리·최소 인스턴스 · GPU)
try {
  const r = await c.request({ url: `https://run.googleapis.com/v2/projects/${P}/locations/-/services?pageSize=100` });
  for (const s of r.data.services || []) { const ct = s.template?.containers?.[0]?.resources || {}; const sc = s.template?.scaling || {}; console.log(" R 서비스", s.name.split("/").pop(), "|", s.name.split("/")[3], "| cpu", ct.limits?.cpu, "mem", ct.limits?.memory, "| gpu", ct.limits?.["nvidia.com/gpu"] || 0, "| 최소", sc.minInstanceCount || 0, "최대", sc.maxInstanceCount || "", "| cpu항상", ct.cpuIdle === false ? "예" : "아니오", "| 동시", s.template?.maxInstanceRequestConcurrency); }
} catch (e) { console.log(" R 오류 서비스 목록", String(e.response?.data?.error?.message || e.message).slice(0, 150)); }
// 결제 정보 (권한이 있으면)
try { const r = await c.request({ url: `https://cloudbilling.googleapis.com/v1/projects/${P}/billingInfo` }); console.log(" R 결제계정", r.data.billingEnabled, r.data.billingAccountName ? "연결됨" : ""); } catch (e) { console.log(" R 결제정보 못 읽음", String(e.response?.data?.error?.message || e.message).slice(0, 100)); }
// 빌드 횟수 (배포마다 Cloud Build)
try {
  const r = await c.request({ url: `https://cloudbuild.googleapis.com/v1/projects/${P}/locations/asia-northeast3/builds?pageSize=500&filter=${encodeURIComponent(`create_time>"${start.toISOString()}"`)}` });
  const b = r.data.builds || []; const m = {}; let sec = 0;
  for (const x of b) { const d = day(x.createTime); m[d] = (m[d] || 0) + 1; if (x.startTime && x.finishTime) sec += (Date.parse(x.finishTime) - Date.parse(x.startTime)) / 1e3; }
  console.log(" R 빌드 31일", b.length, "회 · 총", (sec / 60).toFixed(0), "분 · 기계", [...new Set(b.map((x) => x.options?.machineType || "기본"))].join(","), "| 날짜별", Object.entries(m).sort().slice(-10).map(([d, n]) => `${d}:${n}`).join(" "));
} catch (e) { console.log(" R 오류 빌드", String(e.response?.data?.error?.message || e.message).slice(0, 150)); }
console.log(" R 끝");
