// 점검(읽기 전용): NFL 유튜브 영상 2건이 이슈가 된 이유
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db } = await import("./src/db.js");
const { hash, canonicalUrl } = await import("./src/util.js");
for (const v of ["u_0oNDX8cPg", "la8GtR8KG7E"]) {
  const s = await db.doc(`posts/${hash(canonicalUrl(`https://www.youtube.com/watch?v=${v}`))}`).get();
  const p = s.data() || {};
  console.log("V", v, JSON.stringify({ exists: s.exists, title: p.title, source: p.source, fav: p.fav, must: p.must, via: p.via, query: p.query, kw: p.kw, kwGroups: p.kwGroups, targets: p.targets, isIssue: p.isIssue, desc: String(p.descFull || p.desc || "").slice(0, 400) }));
}
