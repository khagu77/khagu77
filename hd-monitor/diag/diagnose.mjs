// 수집 PC 연결 확인 (읽기만)
import { initializeApp } from "firebase-admin/app"; initializeApp();
import { getStorage } from "firebase-admin/storage";
const b = getStorage().bucket("linesquare--monitor-daily");
const J = (n) => b.file(n).download().then(([x]) => JSON.parse(x.toString())).catch(() => null);
const kst = (t) => new Date(t + 9 * 3600e3).toISOString().slice(5, 19).replace("T", " ");
const pc = await J("web/pc.json"), live = await J("web/live.json");
console.log(" R 지금", kst(Date.now()), "| 수집 PC", pc ? `${kst(pc.at)} ${pc.client} 수집중 ${pc.busy}` : "신호 없음", "| 진행", live ? `${live.running} ${kst(live.at)}` : "없음");
