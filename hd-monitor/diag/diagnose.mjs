// 점검(읽기 전용): 비용 원인 찾기 — 최근 5일 함수별 실행 시간·횟수(Cloud Monitoring) · 이미지 저장소 크기
import { GoogleAuth } from "google-auth-library";
const P = "linesquare--monitor";
const auth = new GoogleAuth({ scopes: ["https://www.googleapis.com/auth/cloud-platform"] });
const tok = (await (await auth.getClient()).getAccessToken()).token;
const H = { Authorization: `Bearer ${tok}` };
const end = new Date(), start = new Date(Date.now() - 5 * 86400e3);
async function ts(filter, aligner = "ALIGN_SUM", reducer = "REDUCE_SUM", group = "resource.label.service_name") {
  const q = new URLSearchParams({ filter, "interval.startTime": start.toISOString(), "interval.endTime": end.toISOString(), "aggregation.alignmentPeriod": `${5 * 86400}s`, "aggregation.perSeriesAligner": aligner, "aggregation.crossSeriesReducer": reducer, "aggregation.groupByFields": group });
  const r = await fetch(`https://monitoring.googleapis.com/v3/projects/${P}/timeSeries?${q}`, { headers: H });
  const j = await r.json();
  if (!r.ok) return console.log("오류", r.status, JSON.stringify(j).slice(0, 200));
  return (j.timeSeries || []).map((t) => [t.resource?.labels?.service_name || t.metric?.labels?.[group.split(".").pop()] || "?", t.points?.[0]?.value]);
}
const show = (name, rows, f = (v) => v) => { console.log("==", name); for (const [k, v] of (rows || []).sort((a, b) => f(b[1]) - f(a[1]))) console.log("R", k, f(v)); };
const num = (v) => Number(v?.int64Value ?? v?.doubleValue ?? 0);
show("요청 수(5일)", await ts('metric.type="run.googleapis.com/request_count"'), num);
show("청구 인스턴스 시간 초(5일)", await ts('metric.type="run.googleapis.com/container/billable_instance_time"'), num);
// 메모리 크기
const svc = await (await fetch(`https://run.googleapis.com/v2/projects/${P}/locations/asia-northeast3/services`, { headers: H })).json();
for (const s of svc.services || []) console.log("S", s.name.split("/").pop(), s.template?.containers?.[0]?.resources?.limits?.memory, s.template?.containers?.[0]?.resources?.limits?.cpu, "최소", s.template?.scaling?.minInstanceCount || 0);
// Cloud Build 횟수 (5일)
const b = await (await fetch(`https://cloudbuild.googleapis.com/v1/projects/${P}/locations/asia-northeast3/builds?pageSize=500&filter=${encodeURIComponent(`create_time>"${start.toISOString()}"`)}`, { headers: H })).json();
const bl = b.builds || []; let sec = 0; for (const x of bl) if (x.startTime && x.finishTime) sec += (new Date(x.finishTime) - new Date(x.startTime)) / 1000;
console.log("B 빌드", bl.length, "건 · 총", Math.round(sec / 60), "분", b.error ? JSON.stringify(b.error).slice(0, 150) : "", b.nextPageToken ? "(더 있음)" : "");
// Artifact Registry 저장소 크기
const ar = await (await fetch(`https://artifactregistry.googleapis.com/v1/projects/${P}/locations/asia-northeast3/repositories`, { headers: H })).json();
for (const r of ar.repositories || []) console.log("A", r.name.split("/").pop(), Math.round(Number(r.sizeBytes || 0) / 1e6), "MB", JSON.stringify(r.cleanupPolicies || {}).slice(0, 120));
if (ar.error) console.log("A 오류", JSON.stringify(ar.error).slice(0, 150));
