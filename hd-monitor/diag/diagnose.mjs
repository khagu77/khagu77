// 점검(읽기 전용): '삼성화재'가 들어간 이슈 글 — 어느 그룹·키워드로 걸렸는지, 지금 규칙으로는 어떻게 되는지
import { initializeApp } from "firebase-admin/app";
import { getFirestore, Timestamp } from "firebase-admin/firestore";
import { buildContext, classify } from "./src/classify.js";
const db = getFirestore(initializeApp(), "hdmon");
const ctx = buildContext((await db.doc("settings/main").get()).data());
const snap = await db.collection("posts").where("collectedAt", ">=", Timestamp.fromMillis(Date.now() - 7 * 86400e3)).get();
let n = 0;
for (const d of snap.docs) {
  const p = d.data();
  if (!(p.isIssue || p.must) || !/삼성\s*화재/.test(`${p.title} ${p.desc}`)) continue;
  const c = classify({ ...p, desc: p.descFull || p.desc, requireMatch: false }, ctx);
  if (n++ < 40) console.log(`[${p.channel}] ${String(p.title).slice(0, 50)} | 저장: ${(p.kwGroups || []).join(",")} / ${(p.kw || []).slice(0, 3).join(",")} | 지금: ${c ? (c.isIssue ? c.kwGroups.join(",") + " / " + c.kw.slice(0, 3).join(",") : "가비지") : "제외"}`);
}
console.log("합계", n);
