// 점검(읽기 전용): 네이버 뉴스 댓글수 대기열 상태 + 최근 뉴스 이슈 글의 주소 형태·댓글수 채움 비율
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db } = await import("./src/db.js");
const now = Date.now();
const st = (await db.doc("state/news_cmt_queue").get()).data() || {};
const items = st.items || [];
const live = items.filter((x) => now - x.at < 48 * 3600e3);
const due = live.filter((x) => x.next <= now);
const never = live.filter((x) => x.next === x.at); // 한 번도 값을 못 받은 것
const age = (ms) => `${Math.round(ms / 60e3)}분`;
console.log("대기열 전체", items.length, "· 48시간 안", live.length, "· 지금 확인할 차례", due.length, "· 한 번도 못 받음", never.length);
console.log("차례 밀린 순 앞 8개(오래 기다린 순):", due.sort((a, b) => a.next - b.next).slice(0, 8).map((x) => `${x.oid}/${x.aid} 기다림 ${age(now - x.next)}`).join(" | "));
const old = never.filter((x) => now - x.at > 3 * 3600e3);
console.log("3시간 넘게 한 번도 못 받은 기사", old.length);
// 대기열 기사들의 댓글수 채움 상태
const ids = live.map((x) => x.id).slice(-300);
const snaps = ids.length ? await db.getAll(...ids.map((id) => db.doc(`posts/${id}`)), { fieldMask: ["comments", "title"] }) : [];
const withC = snaps.filter((s) => s.exists && Number.isFinite(s.data().comments));
console.log("대기열 기사 중 댓글수 있음", withC.length, "/", snaps.length, "· 0보다 큼", withC.filter((s) => s.data().comments > 0).length);
// 최근 6시간 뉴스 이슈 글 주소 형태
const since = new Date(now - 6 * 3600e3);
const qs = await db.collection("posts").where("collectedAt", ">=", since).select("channel", "url", "isIssue", "must", "comments").limit(2500).get();
const news = qs.docs.map((d) => d.data()).filter((p) => p.channel === "news" && (p.isIssue || p.must));
const host = {};
for (const p of news) { const u = String(p.url || ""); const k = /n\.news\.naver\.com\/mnews\/article\/\d{3}\/\d{6,}/.test(u) ? "네이버 mnews(대기열 대상)" : (u.match(/^https?:\/\/([^/]+)/)?.[1] || "?"); host[k] = (host[k] || 0) + 1; }
console.log("최근 6시간 글", qs.size, "· 뉴스 이슈 글", news.length);
console.log("주소 형태:", JSON.stringify(Object.entries(host).sort((a, b) => b[1] - a[1]).slice(0, 15)));
const nv = news.filter((p) => /naver\.com/.test(p.url || ""));
console.log("네이버 주소 예시(대기열 아님):", nv.filter((p) => !/n\.news\.naver\.com\/mnews\/article/.test(p.url)).slice(0, 5).map((p) => p.url).join(" | "));
