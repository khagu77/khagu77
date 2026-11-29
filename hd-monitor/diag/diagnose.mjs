// 점검(읽기 전용): 인스타그램 쏘나타 글이 가비지인 이유
import { initializeApp } from "firebase-admin/app";
import { getFirestore, Timestamp } from "firebase-admin/firestore";
import { buildContext, classify } from "./src/classify.js";
const db = getFirestore(initializeApp(), "hdmon");
const s = (await db.doc("settings/main").get()).data();
const ctx = buildContext(s);
const snap = await db.collection("posts").where("collectedAt", ">=", Timestamp.fromMillis(Date.now() - 6 * 3600e3)).get();
for (const d of snap.docs) {
  const p = d.data();
  if (p.channel !== "instagram" || !/그냥 사용/.test(p.title)) continue;
  console.log(JSON.stringify({ id: d.id, title: p.title, desc: p.desc, isIssue: p.isIssue, kw: p.kw, kwGroups: p.kwGroups, targets: p.targets, excluded: p.excluded }));
  const c = classify({ ...p, requireMatch: false }, ctx);
  console.log("지금 분류", JSON.stringify(c && { isIssue: c.isIssue, kw: c.kw, kwGroups: c.kwGroups, targets: c.targets }));
}
for (const g of s.keywordGroups) if (["quality", "q_symptom"].includes(g.id)) console.log(g.id, "near", g.nearTarget, "ch", g.channels, "except:", String(g.except).slice(0, 400));
