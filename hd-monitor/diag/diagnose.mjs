// 점검(읽기 전용): 유튜브 분석 시스템 바꾼 뒤 상태 — 이미지·환경값 같은지 · 요청 정상인지
import { GoogleAuth } from "google-auth-library";
const c = await new GoogleAuth({ scopes: ["https://www.googleapis.com/auth/cloud-platform"] }).getClient();
const B = "projects/linesquare--monitor/locations/asia-northeast3/services/hyundai-youtube-monitor";
const revs = (await c.request({ url: `https://run.googleapis.com/v2/${B}/revisions?pageSize=50` })).data.revisions || [];
revs.sort((a, b) => +new Date(b.createTime) - +new Date(a.createTime));
for (const r of revs.slice(0, 3)) { const ct = r.containers?.[0] || {}; console.log(" R 리비전", r.name.split("/").pop(), new Date(+new Date(r.createTime) + 9 * 3600e3).toISOString().slice(5, 16), "| 이미지", (ct.image || "").split("@").pop().slice(0, 20), "| 환경값", (ct.env || []).length, "| 동시", r.maxInstanceRequestConcurrency, "| 메모리", ct.resources?.limits?.memory); }
const r = await c.request({ url: "https://logging.googleapis.com/v2/entries:list", method: "POST", data: { resourceNames: ["projects/linesquare--monitor"], filter: `timestamp>="${new Date(Date.now() - 20 * 60e3).toISOString()}" AND resource.labels.service_name="hyundai-youtube-monitor" AND httpRequest.status>0`, orderBy: "timestamp desc", pageSize: 200 } });
const st = {}; for (const e of r.data.entries || []) { const k = `${e.resource.labels.revision_name?.split("-").pop()}:${e.httpRequest.status}`; st[k] = (st[k] || 0) + 1; }
console.log(" R 최근 20분 요청(리비전:상태)", JSON.stringify(st));
