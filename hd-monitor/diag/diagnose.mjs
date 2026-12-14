// 점검(읽기 전용): 네이버 검색 화면 차단 기록 (최근 수집 30회 · naverweb 상태)
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db } = await import("./src/db.js");
const { getState } = await import("./src/db.js");
const kst = (t) => new Date((t?.toMillis ? t.toMillis() : +t) + 9 * 3600e3).toISOString().slice(5, 16).replace("T", " ");
const st = await getState("naverweb");
console.log(" R 상태 blocks", st.blocks, "· 쉼 끝", st.blockedUntil ? kst(st.blockedUntil) : "-", "· 지금", kst(Date.now()));
const runs = (await getState("runs")).items || [];
for (const r of runs) {
  const nv = (r.log || []).filter((x) => /네이버 검색 화면|네이버 (news|blog|cafe)/.test(x));
  console.log(" R", kst(r.at), nv.join(" / ").slice(0, 220) || "(네이버 검색 화면 없음)");
}
