// 점검(읽기 전용): 수집 도우미 실행 기록 · 뉴스 댓글 대기열 · 뽐뿌 글 조회수/댓글수
import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
const db = getFirestore(initializeApp(), "hdmon");
const kst = (d) => new Date(+d + 9 * 3600e3).toISOString().slice(5, 16).replace("T", " ");
const ext = (await db.doc("state/ext_runs").get()).data();
for (const r of (ext?.items || ext?.runs || []).slice(0, 8)) console.log("도우미", kst(r.at.toDate()), r.client, "| 받음", r.received, "새", r.created, "|", r.naver, "|", (r.log || []).join(" / ").slice(0, 300));
const q = (await db.doc("state/news_cmt_queue").get()).data();
const items = q?.items || [];
const now = Date.now();
console.log("뉴스 댓글 대기열", items.length, "건 · 지금 차례", items.filter((x) => x.next <= now).length, "· 한 번이라도 확인", items.filter((x) => x.next > x.at).length);
const ns = await db.collection("posts").where("channel", "==", "news").orderBy("collectedAt", "desc").limit(300).get();
const withC = ns.docs.filter((d) => typeof d.data().comments === "number");
console.log("최근 뉴스 300건 중 댓글수 있음", withC.length, withC.slice(0, 5).map((d) => `${d.data().comments}:${d.data().title.slice(0, 15)}`));
const pp = await db.collection("posts").where("channel", "==", "ppomppu").orderBy("collectedAt", "desc").limit(15).get();
for (const d of pp.docs) { const p = d.data(); console.log("뽐뿌", kst(p.collectedAt.toDate()), "조회", p.views, "댓글", p.comments, "|", p.via, "|", p.title.slice(0, 25)); }
