// 점검(읽기 전용): 카페 이름 장부와 상위 동호회 글의 이름 필드
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db } = await import("./src/db.js");
const book = (await db.doc("status/cafeNames").get()).data()?.names || {};
console.log("장부 수", Object.keys(book).length);
for (const c of ["dfstore", "tobloomer", "shiftouch", "font1", "allumpc", "musiclord", "tucsonclub"]) {
  const qs = await db.collection("posts").where("sourceId", "in", [c, c.toUpperCase()]).limit(5).select("source", "sourceId", "url", "channel", "via").get();
  const qs2 = qs.size ? qs : await db.collection("posts").where("channel", "==", "cafe").orderBy("collectedAt", "desc").limit(400).select("source", "sourceId", "url", "via").get();
  const s = qs2.docs.map((d) => d.data()).filter((x) => String(x.sourceId || "").toLowerCase() === c || String(x.url || "").toLowerCase().includes(`/${c}/`)).slice(0, 3);
  console.log(c, "장부:", book[c] || "-", "| 글:", JSON.stringify(s.map((x) => [x.source, x.sourceId, x.via, String(x.url).slice(0, 60)])));
}
