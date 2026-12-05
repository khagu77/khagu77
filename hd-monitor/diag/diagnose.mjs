// 1회(사용자 승인): 중고차 구매 뒤 문제 글 살리기 — 품질 그룹 제외어에서 '중고차' 빼기 · 서비스 그룹에 중고차*블루핸즈 등 규칙 + 예외 무시어 — 다시 분류 없음
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { getSettings } = await import("./src/db.js");
const { saveTracked } = await import("./src/settingsTrack.js");
const s = await getSettings(true);
const sp = (x) => String(x || "").split("+").map((w) => w.trim()).filter(Boolean);
const ADD = ["인증 중고차*불만", "인증중고차*불만", "인증 중고차*문제", "인증중고차*문제", "인증 중고차*상태", "인증중고차*상태", "인증 중고차*하자", "인증중고차*하자", "중고차*블루핸즈", "중고차*하이테크센터", "중고차*파란손", "중고차*멍든손"];
const UNLESS = ["불만", "하자", "고장", "문제", "결함", "블루핸즈", "하이테크센터", "파란손", "멍든손", "수리", "환불", "보상", "상태가"];
const groups = (s.keywordGroups || []).map((g) => {
  if (["service", "yt_service"].includes(g.id)) {
    const r = sp(g.rules); for (const w of ADD) if (!r.includes(w)) r.push(w);
    const u = sp(g.exceptUnless); for (const w of UNLESS) if (!u.includes(w)) u.push(w);
    console.log("R", g.id, "규칙 중고차:", r.filter((x) => /중고차/.test(x)).join(" , "), "| 예외 무시:", u.join(" + "));
    return { ...g, rules: r.join(" + "), exceptUnless: u.join(" + ") };
  }
  const ex = sp(g.except);
  if (g.issue && ex.includes("중고차")) { console.log("R", g.id, g.name, "제외어에서 '중고차' 뺌"); return { ...g, except: ex.filter((w) => w !== "중고차").join(" + ") }; }
  return g;
});
console.log("R 저장", JSON.stringify(await saveTracked({ keywordGroups: groups }, "자동: 중고차 구매 뒤 문제 글 살리기")).slice(0, 150));
