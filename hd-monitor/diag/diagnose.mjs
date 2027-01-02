// 실시간 결과 들어오는지 (읽기만 · 숫자만)
import { initializeApp } from "firebase-admin/app"; initializeApp();
import { getStorage } from "firebase-admin/storage";
const b = getStorage().bucket("linesquare--monitor-daily");
const J = (n) => b.file(n).download().then(([x]) => JSON.parse(x.toString())).catch(() => null);
const kst = (t) => new Date(t + 9 * 3600e3).toISOString().slice(5, 19).replace("T", " ");
for (let i = 0; i < 3; i++) {
  const live = await J("web/live.json"), lr = await J("web/liveRun.json");
  console.log(" R", kst(Date.now()), "진행", live ? `running=${live.running} ${kst(live.at)} n=${live.n} ${live.done}/${live.total}` : "없음", "| 실시간", lr ? `running=${lr.running} ${kst(lr.at)} 곳=${lr.sources.length} 글=${lr.rows.length} ${lr.done}/${lr.total} 진행중곳=${lr.sources.filter((s) => /^(본문|판정|글 목록|후보)/.test(s.status)).length}` : "없음");
  if (i < 2) await new Promise((r) => setTimeout(r, 45000));
}
