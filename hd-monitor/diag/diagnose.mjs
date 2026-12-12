// 점검(읽기 전용) — '더 뉴 그랜저' 인스타 글이 왜 '보안·유출'로 갔는지
import { initializeApp } from "firebase-admin/app"; initializeApp();
const { db } = await import("./src/db.js");
const { LEAK_STRONG, LEAK_NEW, LEAK_SHOW, LEAK_NOT, LEAK_DOC, LEAK_DOC_NOT } = await import("./src/leak.js");
const since = new Date(Date.now() - 6 * 3600e3);
const snap = await db.collection("posts").where("collectedAt", ">=", since).get();
for (const d of snap.docs) {
  const p = d.data(); if (p.channel !== "instagram" || !/그랜저/.test(p.title || "")) continue;
  const t = `${p.title || ""} ${p.desc || ""}`;
  const m = (re) => (t.match(re) || [""])[0];
  console.log(" R", d.id, "|", p.source, "| must", p.must, "| leakWatch", p.leakWatch, "| alerted", p.alerted, "|", (p.kwGroups || []).join(","));
  console.log(" R  STRONG=", m(LEAK_STRONG), "NEW=", m(LEAK_NEW), "SHOW=", m(LEAK_SHOW), "NOT=", m(LEAK_NOT), "DOC=", m(LEAK_DOC), "DOCNOT=", m(LEAK_DOC_NOT));
  console.log(" R  본문:", t.replace(/\s+/g, " ").slice(0, 500));
}
