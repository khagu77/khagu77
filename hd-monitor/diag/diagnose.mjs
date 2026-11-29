// 점검(읽기 전용): 특정 기사가 왜 카톡이 안 갔는지
import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { buildContext, classify } from "./src/classify.js";
import { canonicalUrl, hash } from "./src/util.js";
const db = getFirestore(initializeApp(), "hdmon");
const s = (await db.doc("settings/main").get()).data();
const ctx = buildContext(s);
const url = "https://n.news.naver.com/mnews/article/001/0016469544";
const id = hash(canonicalUrl(url));
let d = await db.doc(`posts/${id}`).get();
if (!d.exists) { const q = await db.collection("posts").where("url", "==", url).get(); d = q.docs[0] || d; }
if (!d.exists) console.log("저장 안 됨", id);
else {
  const p = d.data();
  const kst = (t) => t?.toDate ? new Date(t.toDate().getTime() + 9 * 3600e3).toISOString().slice(0, 16) : t;
  console.log(JSON.stringify({ id: d.id, title: p.title, desc: String(p.desc).slice(0, 200), source: p.source, isIssue: p.isIssue, alert: p.alert, alerted: p.alerted, noAlert: p.noAlert, dupOf: p.dupOf, kw: p.kw, kwGroups: p.kwGroups, targets: p.targets, via: p.via, query: p.query, postedAt: kst(p.postedAt), time: kst(p.time), collectedAt: kst(p.collectedAt) }, null, 1));
  const c = classify({ ...p, requireMatch: false }, ctx);
  console.log("지금 분류", JSON.stringify(c && { isIssue: c.isIssue, alert: c.alert, kw: c.kw, kwGroups: c.kwGroups, targets: c.targets, noAlert: c.noAlert }));
  if (p.dupOf) { const r = (await db.doc(`posts/${p.dupOf}`).get()).data(); console.log("대표 기사", p.dupOf, r?.title, "alert", r?.alert, "alerted", r?.alerted); }
}
console.log("알림 설정", JSON.stringify({ ...s.alert, to: undefined, targets: undefined }).slice(0, 600));
const st = (await db.doc("state/alert_recent").get()).data();
console.log("최근 보낸 알림 수", (st?.items || []).length);
