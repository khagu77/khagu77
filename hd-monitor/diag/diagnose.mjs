// 1회(사용자 승인): 서비스·멤버십·정책 그룹(뉴스·카페용 + 유튜브·커뮤니티용)에서 그냥 '중고차' 빼고 '인증 중고차*불만'만 · 중고차 판매 글 제외어 추가 — 다시 분류 없음
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { getSettings } = await import("./src/db.js");
const { saveTracked } = await import("./src/settingsTrack.js");
const s = await getSettings(true);
const ADD_EX = ["매물", "만원", "시세", "경매", "무사고", "구매 가능", "판매", "매입", "중고차 수출"];
const groups = (s.keywordGroups || []).map((g) => {
  if (!["service", "yt_service"].includes(g.id)) return g;
  const rules = String(g.rules || "").split("+").map((x) => x.trim()).filter(Boolean);
  const out = rules.filter((r) => r !== "중고차" && r !== "인증 중고차" && r !== "인증중고차");
  for (const r of ["인증 중고차*불만", "인증중고차*불만", "인증 중고차*문제"]) if (!out.includes(r)) out.push(r);
  const ex = String(g.except || "").split("+").map((x) => x.trim()).filter(Boolean);
  for (const w of ADD_EX) if (!ex.includes(w)) ex.push(w);
  console.log("R", g.id, "| 중고차 규칙 전", rules.filter((r) => /중고차/.test(r)).join(" , "), "→ 후", out.filter((r) => /중고차/.test(r)).join(" , "), "| 제외어", ex.join(" + "));
  return { ...g, rules: out.join(" + "), except: ex.join(" + ") };
});
console.log("R 저장", JSON.stringify(await saveTracked({ keywordGroups: groups }, "자동: 서비스 그룹 중고차 매물 글 제외")).slice(0, 150));
