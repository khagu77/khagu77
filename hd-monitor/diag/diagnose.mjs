// 점검(읽기 전용): 클리앙 수집 · 수집 도우미 버전·뉴스 댓글 · 감시 상태
import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
const db = getFirestore(initializeApp(), "hdmon");
const kst = (t) => (t ? new Date((t.toMillis ? t.toMillis() : +new Date(t)) + 9 * 3600e3).toISOString().slice(5, 16).replace("T", " ") : "-");
const w = (await db.doc("state/watch").get()).data() || {};
console.log("채널별 마지막 새 글:", Object.entries(w.last || {}).map(([k, v]) => `${k}=${kst(v)}`).join(" "));
console.log("감시 경보 중:", JSON.stringify(Object.keys(w.alerted || {}).filter((k) => k.startsWith("health:"))));
const runs = (await db.doc("state/runs").get()).data()?.items || [];
console.log("\n서버 수집 최근 기록 (클리앙·커뮤니티 관련 줄):");
for (const r of runs.slice(0, 40)) { const l = (r.log || []).filter((x) => /클리앙|clien|커뮤니티|게시판|보배/i.test(x)); if (l.length) console.log(kst(r.at), l.join(" | ").slice(0, 300)); }
const s = (await db.doc("settings/main").get()).data();
console.log("\n게시판 설정:", JSON.stringify((s.boards || []).map((b) => `${b.name}:${b.url}`)).slice(0, 600));
console.log("collect:", JSON.stringify({ community: s.collect?.community, serverPpomppu: s.collect?.serverPpomppu }));
const ext = (await db.doc("state/ext_runs").get()).data()?.items || [];
console.log("\n수집 도우미 최근 보고:");
for (const r of ext.slice(0, 12)) console.log(kst(r.at), r.client, `받음 ${r.received} 새 글 ${r.created}`, (r.log || []).filter((x) => /댓글|클리앙|오류|실패/.test(x)).join(" | ").slice(0, 200));
const q = (await db.doc("state/news_cmt_queue").get()).data();
console.log("\n뉴스 댓글 대기열:", q ? JSON.stringify({ n: (q.items || q.queue || []).length, keys: Object.keys(q) }) : "없음");
const recentNews = await db.collection("posts").where("channel", "==", "news").orderBy("collectedAt", "desc").limit(60).get().catch((e) => ({ docs: [], err: e.message }));
const withC = recentNews.docs.filter((d) => typeof d.data().comments === "number");
console.log("최근 언론 60건 중 댓글수 있는 글:", withC.length, recentNews.err || "", withC.slice(0, 5).map((d) => `${d.data().comments}:${String(d.data().title).slice(0, 20)}`).join(" / "));
const recentClien = await db.collection("posts").where("channel", "==", "clien").orderBy("collectedAt", "desc").limit(5).get().catch((e) => ({ docs: [], err: e.message }));
console.log("최근 클리앙 글:", recentClien.err || recentClien.docs.map((d) => `${kst(d.data().collectedAt)} ${d.data().via} ${String(d.data().title).slice(0, 20)}`).join(" / "));
