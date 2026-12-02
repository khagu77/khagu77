// 점검(읽기 전용): 유튜브 2건이 이슈 TOP 에 오른 이유
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db } = await import("./src/db.js");
const { hash, canonicalUrl } = await import("./src/util.js");
for (const v of ["UoUO8XszLT8", "pn4rUVNgZWo"]) {
  const p = (await db.doc(`posts/${hash(canonicalUrl(`https://www.youtube.com/watch?v=${v}`))}`).get()).data() || {};
  console.log("V", v, JSON.stringify({ title: p.title, source: p.source, fav: p.fav, via: p.via, kw: p.kw, kwGroups: p.kwGroups, targets: p.targets, isIssue: p.isIssue, views: p.views, desc: String(p.descFull || p.desc || "").slice(0, 250) }));
}
