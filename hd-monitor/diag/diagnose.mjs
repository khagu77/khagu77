// 점검(읽기 전용): 특정 기사 분류 근거
import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
const db = getFirestore(initializeApp(), "hdmon");
const q = await db.collection("posts").where("url", "==", "https://www.ccdn.co.kr/news/articleView.html?idxno=1114076").get();
for (const d of q.docs) { const p = d.data(); console.log(JSON.stringify({ id: d.id, title: p.title, desc: p.desc, kw: p.kw, kwGroups: p.kwGroups, targets: p.targets, via: p.via, query: p.query })); }
if (!q.size) console.log("못 찾음");
