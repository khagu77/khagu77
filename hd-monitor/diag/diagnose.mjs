// 수정(승인됨): 자동 고도화가 성향 사전에 넣은 숫자·차종·정비소·일반어 17개를 빼고 다시 배우지 않게 막음
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, FieldValue, getSettings, getState, setState } = await import("./src/db.js");
const { norm } = await import("./src/keywords.js");
const { saveTracked } = await import("./src/settingsTrack.js");
const DROP = ["9만4584대", "18개", "5개사", "아이오닉6", "아이오닉9", "봉고3", "블루핸즈", "하이테크", "점검", "또는", "예의", "함께하", "지켜주세", "확대", "첨부", "차량번호", "빌트인캠"];
const K = new Set(DROP.map(norm));
const ruleList = (r) => String(r || "").split(/\s*\+\s*|\n|,/).map((x) => x.trim()).filter(Boolean);
const s = await getSettings(true);
const lex = { ...(s.lexicon || {}) };
const gone = [];
for (const b of ["abuse", "negative", "positive"]) {
  const list = ruleList(lex[b]); const next = list.filter((r) => !K.has(norm(r)));
  for (const r of list) if (K.has(norm(r))) gone.push(`${b}:${r}`);
  lex[b] = next.join(" + ");
}
if (gone.length) await saveTracked({ lexicon: lex }, "관리자 (사용자 요청)");
console.log(" R 사전에서 뺌", gone.length, gone.join(", "));
const st = await getState("autotune_lex");
const blocked = new Set(st.blocked || []); for (const k of K) blocked.add(k);
await setState("autotune_lex", { ...st, blocked: [...blocked].slice(-500) });
console.log(" R 차단 목록", blocked.size);
const q = await db.collection("kwlog").where("action", "==", "add").get();
let u = 0;
for (const d of q.docs) { const e = d.data(); if (String(e.group || "").startsWith("lexicon:") && K.has(norm(e.word)) && !e.undone) { await d.ref.update({ undone: true, undoneBy: "관리자 (사용자 요청)", undoneAt: FieldValue.serverTimestamp() }); u++; } }
console.log(" R 기록 되돌림 표시", u);
const a = (await getSettings(true)).lexicon || {};
console.log(" R 남은 수", Object.keys(a).map((k) => `${k}:${ruleList(a[k]).length}`).join(" "), "| 남은 자동어 확인", ["증상", "냉각수", "라디에이터", "이물질", "의식불명"].filter((w) => ruleList(a.negative).includes(w)).join(","));
