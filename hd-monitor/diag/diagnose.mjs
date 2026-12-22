// 점검(읽기 전용): GV80 멤버스 '엔진오일 펌프 교환' 글 차종 칩이 없는 이유
import { initializeApp } from "firebase-admin/app"; initializeApp();
const { db } = await import("./src/db.js");
const C = await import("./src/classify.js");
const since = new Date(Date.now() - 1 * 86400e3);
const snap = await db.collection("posts").where("collectedAt", ">=", since).orderBy("collectedAt", "desc").limit(4000).get();
const ps = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
const p = ps.find((x) => /엔진오일 펌프 교환/.test(x.title || ""));
if (p) {
  console.log(" R 글", JSON.stringify({ channel: p.channel, fav: p.fav, source: p.source, sourceId: p.sourceId, board: p.board, club: p.club, targets: p.targets, model: p.model, models: p.models, author: p.author }).slice(0, 600));
  console.log(" R 판정", "sourceModel1", C.sourceModel(p, true), "| sourceModel", C.sourceModel(p), "| other", C.otherBrandIn(p), "| in", JSON.stringify(C.modelsIn(p, 1)), "| modelOf", C.modelOf ? C.modelOf(p) : "-");
}
// 같은 동호회 다른 글 몇 건: 칩 조건 확인
const same = ps.filter((x) => p && x.source === p.source).slice(0, 5);
for (const x of same) console.log(" R 같은카페", x.fav, "|", C.sourceModel(x, true), "|", String(x.title).slice(0, 30));
