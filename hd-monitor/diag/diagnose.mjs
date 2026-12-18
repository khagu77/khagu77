// 점검(읽기 전용): 동기화로 들어온 김한용 영상이 목록 어디에 보이는지 (카테고리 · 숨김 · 중복)
const { db } = await import("./src/db.js");
const { hash, canonicalUrl } = await import("./src/util.js");
const set = (await db.doc("settings/main").get()).data() || {};
console.log(" R 카테고리", JSON.stringify((set.categories || []).map((c) => [c.id, c.name, c.filter, (c.channels || []).join("/"), c.fav || ""])).slice(0, 900));
for (const v of ["8QUa1Up9RKU", "Qh2gMG3HStA", "gA68at9G9yY"]) {
  const d = await db.doc(`posts/${hash(canonicalUrl(`https://www.youtube.com/watch?v=${v}`))}`).get();
  const p = d.data() || {};
  console.log(" R 글", v, d.exists, JSON.stringify({ cats: p.cats, isIssue: p.isIssue, hidden: p.hidden, dupOf: p.dupOf, excluded: p.excluded, fav: p.fav, sourceId: p.sourceId, time: p.time?.toDate?.(), col: p.collectedAt?.toDate?.(), sent: p.sentiment }));
}
const ch = (set.youtube?.channels || set.collect?.youtubeChannels || []);
console.log(" R 관심채널 MOCAR", JSON.stringify(ch).match(/[^{}]*MOCAR[^{}]*/)?.[0] || "없음");
