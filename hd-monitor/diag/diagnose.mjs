// 점검(읽기 전용): 최근 4일 통계 — 이슈 수·동호회 차종 집계
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db } = await import("./src/db.js");
for (const day of ["2026-12-18", "2026-12-19", "2026-12-20", "2026-12-21"]) {
  const s = (await db.doc(`stats/${day}`).get()).data() || {};
  const cm = Object.values(s.cafeModel || {}).reduce((a, o) => a + Object.values(o).reduce((x, y) => x + y, 0), 0);
  const rm = Object.values(s.regionModelFav || {}).reduce((a, o) => a + Object.entries(o).filter(([k]) => k !== "차종 미상").reduce((x, [, y]) => x + y, 0), 0);
  const ru = Object.values(s.regionModelFav || {}).reduce((a, o) => a + (o["차종 미상"] || 0), 0);
  console.log(" R", day, "| 전체", s.total, "| 이슈", s.issue, "| 가비지", s.garbage, "| 관심동호회", JSON.stringify(s.favCafe ? Object.values(s.favCafe).reduce((a, b) => a + b, 0) : 0), "| 동호회 차종 집계", cm, "| 관심동호회 지역별 차종", rm, "미상", ru, "| 다시셈", s.rebuiltAt ? "O" : "-");
}
