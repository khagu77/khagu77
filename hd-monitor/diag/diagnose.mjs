// 점검(읽기 전용): 뽐뿌 '요즘 베스티 역주행 핫하네요' 글이 왜 이슈로 잡혔는지
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db } = await import("./src/db.js");
const qs = await db.collection("posts").where("url", "in", ["https://www.ppomppu.co.kr/zboard/view.php?id=freeboard&no=10223027", "https://m.ppomppu.co.kr/new/bbs_view.php?id=freeboard&no=10223027"]).get();
for (const d of qs.docs) { const p = d.data(); delete p.vec; console.log(" R", d.id, JSON.stringify({ ...p, desc: String(p.desc || "").slice(0, 400) }).slice(0, 2500)); }
if (!qs.size) { const q2 = await db.collection("posts").where("title", "==", "요즘 베스티 역주행 핫하네요").get(); for (const d of q2.docs) { const p = d.data(); console.log(" R", d.id, JSON.stringify({ ...p, desc: String(p.desc || "").slice(0, 400) }).slice(0, 2500)); } }
