// 사용자 승인 작업: 최근 3일 언론 글 중 '같은 언론사 + 같은 제목' 중복 정리 (네이버 기준)
// 대표 글 1건만 남기고 (구글 뉴스판이면 네이버 주소로 보강) 나머지는 숨김 + sameOf 표시 · 순위(status/top)에서도 뺌
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db } = await import("./src/db.js");
const { sameKey, isNaverArticle } = await import("./src/store.js");
const since = new Date(Date.now() - 3 * 86400e3);
const qs = await db.collection("posts").where("channel", "==", "news").where("collectedAt", ">=", since)
  .select("title", "source", "url", "via", "site", "dupOf", "dupCount", "collectedAt", "comments", "hidden", "alerted", "sameOf").get();
const groups = new Map();
for (const d of qs.docs) { const x = { id: d.id, ...d.data() }; if (x.sameOf) continue; const k = sameKey(x.title, x.source); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(x); }
const ms = (t) => t?.toMillis?.() || 0;
let nGroups = 0, nHidden = 0, nNaver = 0;
const hiddenIds = new Set(), urlFix = new Map();
const batch = [];
for (const [, m] of groups) {
  if (m.length < 2) continue;
  nGroups++;
  m.sort((a, b) => (b.alerted ? 1 : 0) - (a.alerted ? 1 : 0) || (a.dupOf ? 1 : 0) - (b.dupOf ? 1 : 0) || ms(a.collectedAt) - ms(b.collectedAt));
  const rep = m[0], rest = m.slice(1);
  const nv = m.find((x) => isNaverArticle(x.url));
  const patch = {};
  if (nv && !isNaverArticle(rep.url)) { Object.assign(patch, { url: nv.url, via: nv.via || "", site: nv.site || rep.site || null, naverMerged: true }); urlFix.set(rep.id, nv.url); nNaver++; }
  const cm = m.map((x) => x.comments).filter((c) => typeof c === "number");
  if (cm.length) patch.comments = Math.max(...cm);
  const dec = rest.filter((x) => x.dupOf === rep.id).length;
  if (dec) patch.dupCount = Math.max(0, (rep.dupCount || 0) - dec);
  if (Object.keys(patch).length) batch.push([rep.id, patch]);
  for (const x of rest) {
    batch.push([x.id, { hidden: true, sameOf: rep.id, dupOf: rep.id }]);
    hiddenIds.add(x.id); nHidden++;
    // 숨긴 글을 대표로 가리키던 유사 기사는 새 대표로
    if (!x.dupOf) { const ch = await db.collection("posts").where("dupOf", "==", x.id).select().get(); ch.docs.forEach((c) => batch.push([c.id, { dupOf: rep.id }])); }
  }
  if (nGroups <= 5) console.log("예시", rep.title.slice(0, 40), "| 대표", rep.id, isNaverArticle(patch.url || rep.url) ? "네이버" : "구글", "| 숨김", rest.length);
}
for (let i = 0; i < batch.length; i += 400) { const b = db.batch(); batch.slice(i, i + 400).forEach(([id, p]) => b.update(db.doc(`posts/${id}`), p)); await b.commit(); }
await db.runTransaction(async (tx) => {
  const ref = db.doc("status/top"); const s = await tx.get(ref); const items = s.data()?.items || [];
  tx.set(ref, { items: items.filter((x) => !hiddenIds.has(x.id)).map((x) => (urlFix.has(x.id) ? { ...x, url: urlFix.get(x.id) } : x)), at: new Date() });
});
console.log("결과", JSON.stringify({ scanned: qs.size, groups: nGroups, hidden: nHidden, naverUrl: nNaver, writes: batch.length }));
