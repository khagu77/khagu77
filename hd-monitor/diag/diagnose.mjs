// 윈도우 PC 연결·가져오기 확인 (읽기만 · 내용은 안 찍고 수·시각·버전만)
import { initializeApp } from "firebase-admin/app"; initializeApp();
import { getStorage } from "firebase-admin/storage";
const b = getStorage().bucket("linesquare--monitor-daily");
const J = (n) => b.file(n).download().then(([x]) => JSON.parse(x.toString())).catch(() => null);
const kst = (t) => new Date(t + 9 * 3600e3).toISOString().slice(5, 16).replace("T", " ");
const pc = await J("web/pc.json"), live = await J("web/live.json");
console.log(" R 지금", kst(Date.now()), "| 수집 PC 신호", pc ? `${kst(pc.at)} ${pc.client} 수집중 ${pc.busy}` : "없음", "| 진행", live ? `${live.running} ${kst(live.at)}` : "없음");
const by = {};
for (const prefix of ["local/", "idb/"]) {
  const [files] = await b.getFiles({ prefix });
  for (const f of files) { const c = f.metadata.metadata?.client || "?"; const at = +(f.metadata.metadata?.at || 0); const k = c; by[k] = by[k] || { n: 0, last: 0 }; by[k].n++; by[k].last = Math.max(by[k].last, at); }
}
for (const [k, v] of Object.entries(by)) console.log(" R 마지막으로 올린 PC", k, "파일", v.n, "개 · 마지막", v.last ? kst(v.last) : "-");
const [st] = await b.file("local/settings.json").getMetadata().catch(() => [null]);
console.log(" R 설정 파일 마지막 올린 곳", st ? `${st.metadata?.client} ${kst(+st.metadata?.at)}` : "-");
const [db] = await b.getFiles({ prefix: "local/dailyDb/" });
console.log(" R 수집 기록 파일", db.length, "개");
