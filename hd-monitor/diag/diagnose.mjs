// 점검(읽기 전용): watchTick 최근 실행 로그
import { GoogleAuth } from "google-auth-library";
const c = await new GoogleAuth({ scopes: ["https://www.googleapis.com/auth/logging.read"] }).getClient();
const kst = (t) => new Date(+new Date(t) + 9 * 3600e3).toISOString().slice(5, 19).replace("T", " ");
const since = new Date(Date.now() - 150 * 60e3).toISOString();
const r = await c.request({ url: "https://logging.googleapis.com/v2/entries:list", method: "POST", data: { resourceNames: ["projects/linesquare--monitor"], filter: `timestamp>="${since}" AND (resource.labels.service_name="watchtick" OR resource.labels.function_name="watchTick" OR textPayload:"watchtick" OR protoPayload.resourceName:"watchtick")`, orderBy: "timestamp desc", pageSize: 120 } });
for (const e of r.data.entries || []) console.log(" R", kst(e.timestamp), e.severity, e.resource?.type, e.resource?.labels?.service_name || e.resource?.labels?.function_name || e.resource?.labels?.job_id || "", "|", String(e.textPayload || e.jsonPayload?.message || e.httpRequest?.status || e.protoPayload?.status?.message || JSON.stringify(e.jsonPayload || {})).replace(/\s+/g, " ").slice(0, 200));
console.log(" R 끝", (r.data.entries || []).length);
