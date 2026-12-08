// 점검(읽기 전용): 동호회 글 작성자 빈칸 이유
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, getState } = await import("./src/db.js");
const k = (t) => t ? new Date((t.toMillis ? t.toMillis() : +t) + 9 * 3600e3).toISOString().slice(5, 16) : "-";
const s = await db.collection("posts").where("url", "==", "https://cafe.naver.com/a60a70/1074863").get();
for (const d of s.docs) { const p = d.data(); console.log(" R 글", d.id, JSON.stringify({ author: p.author ?? null, isIssue: p.isIssue, must: p.must, fav: p.fav, src: p.source, via: p.via || p.from || null, col: k(p.collectedAt) })); }
const q = (await getState("cafe_author_queue")).items || [];
const ids = new Set(s.docs.map((d) => d.id));
console.log(" R 대기열", q.length, "건 · 이 글:", JSON.stringify(q.filter((x) => ids.has(x.id)).map((x) => ({ ...x, at: k(x.at), next: x.next ? k(x.next) : null }))));
console.log(" R 대기열 시도분포", JSON.stringify(q.reduce((a, x) => (a[x.tries || 0] = (a[x.tries || 0] || 0) + 1, a), {})));
const st = (await db.doc("status/main").get()).data() || {};
console.log(" R 도우미 마지막", k(st.extLast?.at));
const runs = (await getState("runs")).items || [];
for (const l of runs.flatMap((r) => (r.log || []).map((l) => `${k(r.at)} ${l}`)).filter((l) => /닉네임/.test(l)).slice(0, 10)) console.log(" R 로그", l.slice(0, 160));
