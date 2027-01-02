import { GoogleAuth } from "google-auth-library";
const c = await (new GoogleAuth({ scopes: ["https://www.googleapis.com/auth/cloud-platform"] })).getClient();
const since = new Date(Date.now() - 90 * 60e3).toISOString();
const r = await c.request({ url: "https://logging.googleapis.com/v2/entries:list", method: "POST", data: { resourceNames: ["projects/linesquare--monitor"], filter: `resource.type="cloud_run_revision" AND resource.labels.service_name="ingestexternal" AND httpRequest.requestMethod="POST" AND timestamp>="${since}"`, orderBy: "timestamp desc", pageSize: 200 } });
const kst = (t) => new Date(Date.parse(t) + 9 * 3600e3).toISOString().slice(11, 19);
const by = {};
for (const e of r.data.entries || []) { const k = `${e.httpRequest.status} ${e.httpRequest.userAgent?.slice(0, 60)}`; (by[k] ||= []).push(kst(e.timestamp)); }
for (const [k, v] of Object.entries(by)) console.log(" R", v.length, "건", k, "|", v.slice(0, 4).join(","), "…", v.at(-1));
console.log(" R 끝");
