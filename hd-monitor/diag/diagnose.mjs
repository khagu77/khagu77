// 점검(읽기 전용): 효성 노조 인스타 글이 왜 현대차 글로 잡혔는지
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db } = await import("./src/db.js");
const { HMG_ANY } = await import("./src/alerts.js").catch(() => ({}));
const q = await db.collection("posts").where("url", "in", ["https://www.instagram.com/p/DhBBKqauvYn/", "https://www.instagram.com/p/DhBBKqauvYn"]).get();
for (const d of q.docs) { const p = d.data(); const t = `${p.title || ""} ${p.desc || ""}`;
  console.log(" R", "must", p.must, "| 이슈", p.isIssue, "| 대상", JSON.stringify(p.targets), "| kw", JSON.stringify(p.kw), "| grp", JSON.stringify(p.kwGroups), "| HMG", HMG_ANY ? (t.match(HMG_ANY) || [""])[0] : "?");
  console.log(" R 본문", t.replace(/\s+/g, " ").slice(0, 900)); }
