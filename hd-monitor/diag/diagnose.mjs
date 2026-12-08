// 점검(읽기 전용): Cloud Run 서비스(=서버 기능)별 과금 시간 · 최근 24시간 (Cloud Monitoring)
import { initializeApp, applicationDefault } from "firebase-admin/app";
initializeApp();
const tok = (await applicationDefault().getAccessToken()).access_token;
const proj = process.env.GCLOUD_PROJECT || "linesquare--monitor";
const end = new Date(), start = new Date(Date.now() - 24 * 3600e3);
for (const metric of ["run.googleapis.com/container/billable_instance_time", "run.googleapis.com/request_count"]) {
  const u = new URL(`https://monitoring.googleapis.com/v3/projects/${proj}/timeSeries`);
  u.searchParams.set("filter", `metric.type="${metric}"`);
  u.searchParams.set("interval.startTime", start.toISOString()); u.searchParams.set("interval.endTime", end.toISOString());
  u.searchParams.set("aggregation.alignmentPeriod", "86400s"); u.searchParams.set("aggregation.perSeriesAligner", "ALIGN_SUM");
  u.searchParams.set("aggregation.crossSeriesReducer", "REDUCE_SUM"); u.searchParams.append("aggregation.groupByFields", "resource.label.service_name");
  const r = await fetch(u, { headers: { Authorization: `Bearer ${tok}` } }); const j = await r.json();
  if (!r.ok) { console.log(" R 오류", metric, r.status, JSON.stringify(j).slice(0, 200)); continue; }
  const rows = (j.timeSeries || []).map((t) => [t.resource.labels.service_name, t.points.reduce((a, p) => a + (p.value.doubleValue ?? +p.value.int64Value ?? 0), 0)]).sort((a, b) => b[1] - a[1]);
  console.log(" R", metric.split("/").pop(), rows.slice(0, 20).map(([s, v]) => `${s}=${Math.round(v)}`).join(" · "));
}
