// 1회 작업: 조회수·댓글수 TOP 다시 채우기(최근 7일) → 오늘 작성 글 TOP 확인
import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { updateTop } from "./src/topStats.js";
const db = getFirestore(initializeApp(), "hdmon");
const now = Date.now();
const from = Date.parse(`${new Date(now + 9 * 3600e3).toISOString().slice(0, 10)}T00:00:00+09:00`);
const snap = await db.collection("posts").where("time", ">=", new Date(now - 7 * 86400e3)).get();
const list = snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((p) => typeof p.views === "number" || typeof p.comments === "number");
await updateTop(list);
const top = (await db.doc("status/top").get()).data().items;
const t = top.filter((x) => x.time >= from);
console.log("보관", top.length, "개 · 오늘 작성", t.length, "개");
for (const k of ["views", "comments"]) console.log(k, t.filter((x) => x[k] > 0).sort((a, b) => b[k] - a[k]).slice(0, 6).map((x) => `${x.channel}:${x[k]} ${x.title.slice(0, 20)}`));
