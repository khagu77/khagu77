// 수집 중 진행 신호 확인 (읽기만)
import { initializeApp } from "firebase-admin/app"; initializeApp();
import { getStorage } from "firebase-admin/storage";
const b = getStorage().bucket("linesquare--monitor-daily");
const J = (n) => b.file(n).download().then(([x]) => JSON.parse(x.toString())).catch(() => null);
const kst = (t) => new Date(t + 9 * 3600e3).toISOString().slice(5, 19).replace("T", " ");
const pc = await J("web/pc.json"), live = await J("web/live.json"), last = await J("web/cmdLast.json"), cmd = await J("web/cmd.json");
console.log(" R 지금", kst(Date.now()), "| PC", pc ? `${kst(pc.at)} ${pc.client} busy=${pc.busy}` : "없음");
console.log(" R 진행 파일", live ? `running=${live.running} at=${kst(live.at)} n=${live.n}` : "없음");
console.log(" R 지난 요청", last ? `${last.op} ${kst(last.done)} ${last.result}` : "없음", "| 대기 요청", cmd ? cmd.op : "없음");
