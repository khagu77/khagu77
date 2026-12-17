// 점검(읽기 전용): 더 뉴 싼타페 공개 인스타 글이 왜 유출로 알림됐는지
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db } = await import("./src/db.js");
const L = await import("./src/leak.js");
const rv = (await db.doc("status/revealed").get()).data();
console.log(" R revealed", JSON.stringify(rv?.models || {}));
L.setRevealed(rv?.models || {});
const { Timestamp } = await import("firebase-admin/firestore");
const q = await db.collection("posts").where("collectedAt", ">=", Timestamp.fromMillis(Date.now() - 5 * 3600e3)).get();
for (const d of q.docs) { const p = d.data(); if (!/싼타페/.test(p.title || "") || p.channel !== "instagram") continue;
  const t = `${p.title} ${p.desc || ""}`;
  console.log(" R 글", d.id, "| must", p.must, "| leakWatch", p.leakWatch, "| kw", JSON.stringify(p.kw), "| grp", JSON.stringify(p.kwGroups), "| cats", JSON.stringify(p.cats), "| alerted", p.alerted, p.alertKind || "");
  console.log(" R 판정 models", JSON.stringify(L.revealedModels(t)), "| revealedText", L.revealedText(t), "| leakText", L.leakText(t), "| STRONG", (t.match(L.LEAK_STRONG) || [""])[0], "| NEW", (t.match(L.LEAK_NEW) || [""])[0], "| SHOW", (t.match(L.LEAK_SHOW) || [""])[0]);
  console.log(" R 본문", t.replace(/\s+/g, " ").slice(0, 1200)); }
