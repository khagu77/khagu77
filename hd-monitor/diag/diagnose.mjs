import { initializeApp } from "firebase-admin/app"; initializeApp();
import { getFirestore } from "firebase-admin/firestore";
const db = getFirestore("hdmon");
const kst = (t) => new Date(t + 9 * 3600e3).toISOString().slice(5, 16).replace("T", " ");
for (const v of ["issue", "out"]) { const c = await db.collection("posts").where("extSync", "==", v).count().get(); console.log(" R 결과 맞춤", v, c.data().count, "건"); }
const made = await db.collection("posts").where("via", "==", "ext:daily").count().get(); console.log(" R 일일동향에서 새로 넣은 글", made.data().count, "건");
const it = {}; const s = await db.collection("posts").where("extSync", "==", "issue").select("itype", "extAt").get();
let last = 0; for (const d of s.docs) { it[d.get("itype") || "(없음)"] = (it[d.get("itype") || "(없음)"] || 0) + 1; last = Math.max(last, d.get("extAt")?.toMillis?.() || +d.get("extAt") || 0); }
console.log(" R 이슈 구분", JSON.stringify(it), "· 마지막 맞춤", last ? kst(last) : "-");
