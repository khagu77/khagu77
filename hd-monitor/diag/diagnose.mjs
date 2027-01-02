// 웹 수정본 학습 저장을 확장이 가져가 합쳤는지 확인 (읽기만 · 내용은 안 찍고 수·시각만)
import { initializeApp } from "firebase-admin/app"; initializeApp();
import { getStorage } from "firebase-admin/storage";
const b = getStorage().bucket("linesquare--monitor-daily");
const J = (n) => b.file(n).download().then(([x]) => JSON.parse(x.toString())).catch(() => null);
const kst = (t) => new Date(t + 9 * 3600e3).toISOString().slice(5, 16).replace("T", " ");
const [w] = await b.getFiles({ prefix: "web/saves/" });
console.log(" R 웹 저장 대기", w.length ? `${w.length}개 파일` : "없음");
const L = (await J("local/pptLearned.json")) || [], E = (await J("local/pptExamples.json")) || [], S = (await J("local/layoutSamples.json")) || [];
console.log(" R 학습 메모", L.length, "건 · 맨 앞", L[0] ? `${kst(L[0].at)} ${L[0].from} 고친 칸 ${Object.keys(L[0].ch || {}).join(",")}` : "-");
console.log(" R 확정 예시", E.length, "건 · 앞 4건 시각", E.slice(0, 4).map((x) => kst(x.at)).join(", "));
console.log(" R 배치 견본", S.length, "건 · 맨 앞", S[0] ? kst(S[0].at) : "-");
const P = ((await J("idb/dailyPpts.json")) || []).filter((e) => e && e.date === "2026-12-30");
console.log(" R 12/30 PPT", P.map((e) => `${e.kind}${e.partial ? "(일부)" : ""}${e.web ? "(웹)" : ""} ${e.count}건 ${kst(e.at)}`).join(" | "));
