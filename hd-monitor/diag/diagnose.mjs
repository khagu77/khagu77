// 1.10.192 연결·중지 확인 (읽기만)
import { initializeApp } from "firebase-admin/app"; initializeApp();
import { getStorage } from "firebase-admin/storage";
const b = getStorage().bucket("linesquare--monitor-daily");
const J = (n) => b.file(n).download().then(([x]) => JSON.parse(x.toString())).catch(() => null);
const kst = (t) => new Date(t + 9 * 3600e3).toISOString().slice(5, 19).replace("T", " ");
const pc = await J("web/pc.json"), live = await J("web/live.json"), last = await J("web/cmdLast.json");
console.log(" R 지금", kst(Date.now()), "| PC", pc ? `${kst(pc.at)} ${pc.client} busy=${pc.busy}` : "없음");
console.log(" R 진행", live ? `running=${live.running} ${kst(live.at)} n=${live.n} ${live.done ?? "-"}/${live.total ?? "-"}` : "없음");
console.log(" R 지난 요청", last ? `${last.op} ${kst(last.done)} ${last.result}` : "없음");
const idx = await J("idb/dailyDbIndex.json");
const [db] = await b.getFiles({ prefix: "local/dailyDb/" });
const newest = db.map((f) => ({ n: f.name, at: +(f.metadata.metadata?.at || 0), c: f.metadata.metadata?.client })).sort((a, b) => b.at - a.at).slice(0, 2);
console.log(" R 최근 올라온 수집 기록", newest.map((x) => `${kst(x.at)} ${x.c}`).join(" | "));
