// 실시간 결과 들어오는지 (읽기만 · 숫자만)
import { initializeApp } from "firebase-admin/app"; initializeApp();
import { getStorage } from "firebase-admin/storage";
const b = getStorage().bucket("linesquare--monitor-daily");
const J = (n) => b.file(n).download().then(([x]) => JSON.parse(x.toString())).catch(() => null);
const kst = (t) => new Date(t + 9 * 3600e3).toISOString().slice(5, 19).replace("T", " ");
const pc = await J("web/pc.json"), live = await J("web/live.json"), lr = await J("web/liveRun.json");
console.log(" R 지금", kst(Date.now()), "| PC", pc ? `${kst(pc.at)} ${pc.client} busy=${pc.busy}` : "없음");
console.log(" R 진행", live ? `running=${live.running} ${kst(live.at)} n=${live.n} ${live.done}/${live.total}` : "없음");
console.log(" R 실시간", lr ? `running=${lr.running} ${kst(lr.at)} 곳=${lr.sources.length} 글=${lr.rows.length} ${lr.done}/${lr.total}` : "없음");
