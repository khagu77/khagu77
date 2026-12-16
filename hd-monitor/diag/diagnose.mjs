// 점검(읽기 전용): 새 이슈 집계(state/trend) 저장 확인 · 수집 기록에 오류가 없는지
import { initializeApp } from "firebase-admin/app";
initializeApp();
await new Promise((r) => setTimeout(r, 7 * 60e3));
const { getState } = await import("./src/db.js");
const kst = (t) => t ? new Date((t.toMillis ? t.toMillis() : +t) + 9 * 3600e3).toISOString().slice(5, 16).replace("T", " ") : "-";
const st = await getState("trend");
const w = st.wj ? JSON.parse(st.wj) : {};
console.log(" R trend since", kst(st.since), "낱말", Object.keys(w).length, "크기", (st.wj || "").length, "옛 맵", !!st.w, "active", JSON.stringify((st.active || []).map((a) => a.q)));
console.log(" R 많이 나온 낱말", Object.entries(w).sort((a, b) => b[1].n - a[1].n).slice(0, 10).map(([k, e]) => `${k}:${e.n}/${e.p}`).join(" "));
for (const [name, k] of [["runs", "runs"], ["ext", "ext_runs"]]) for (const r of ((await getState(k)).items || []).slice(0, 3)) console.log(" R", name, kst(r.at), (r.log || []).filter((x) => /새 이슈|오류/.test(x)).join(" / ") || "오류 없음");
