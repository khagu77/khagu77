// 점검(읽기 전용): 소개 영상 수치 확인(12/14 통계) · 키워드에 '글레오' 있는지
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db } = await import("./src/db.js");
for (const day of ["2026-12-13", "2026-12-14", "2026-12-15"]) {
  const s = (await db.doc(`stats/${day}`).get()).data() || {};
  console.log(" R", day, "total", s.total, "issue", s.issue, "garbage", s.garbage);
}
const st = (await db.doc("settings/main").get()).data();
for (const g of st.keywordGroups || []) {
  const all = `${g.rules || ""} ${g.context || ""}`;
  const hit = ["글레오", "gleo", "플레오스", "pleos"].filter((w) => all.toLowerCase().includes(w));
  if (hit.length) console.log(" R 그룹", g.id, g.name, g.role, "→", hit.join(","));
}
const qs = await db.collection("posts").where("kw", "array-contains", "글레오").limit(3).select("title").get();
console.log(" R kw 글레오 글", qs.size);
