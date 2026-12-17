// 수정(승인됨): 유튜브 분석 시스템(hyundai-youtube-monitor) 동시 처리 16 → 4 (메모리 4GB 초과로 끊김 줄이기 · 비용 그대로)
import { GoogleAuth } from "google-auth-library";
const c = await new GoogleAuth({ scopes: ["https://www.googleapis.com/auth/cloud-platform"] }).getClient();
const N = "projects/linesquare--monitor/locations/asia-northeast3/services/hyundai-youtube-monitor";
const cur = (await c.request({ url: `https://run.googleapis.com/v2/${N}` })).data;
console.log(" R 지금", cur.template?.maxInstanceRequestConcurrency, "| 리비전", cur.latestReadyRevision?.split("/").pop(), "| 이미지", cur.template?.containers?.[0]?.image?.split("/").pop()?.slice(0, 60));
if (cur.template?.maxInstanceRequestConcurrency === 4) { console.log(" R 이미 4"); process.exit(0); }
const op = (await c.request({ url: `https://run.googleapis.com/v2/${N}`, method: "PATCH", data: { template: { ...cur.template, revision: undefined, maxInstanceRequestConcurrency: 4 } } })).data;
let done = op.done, i = 0;
while (!done && i++ < 40) { await new Promise((r) => setTimeout(r, 6000)); const o = (await c.request({ url: `https://run.googleapis.com/v2/${op.name}` })).data; done = o.done; if (o.error) { console.log(" R 실패", JSON.stringify(o.error).slice(0, 200)); process.exit(1); } }
const aft = (await c.request({ url: `https://run.googleapis.com/v2/${N}` })).data;
console.log(" R 바뀜", aft.template?.maxInstanceRequestConcurrency, "| 리비전", aft.latestReadyRevision?.split("/").pop(), "| 트래픽", JSON.stringify(aft.trafficStatuses?.map((t) => [t.revision?.split("/").pop() || t.type, t.percent])), "| 메모리", aft.template?.containers?.[0]?.resources?.limits?.memory, "| 완료", done);
