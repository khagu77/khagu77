// 점검(읽기 전용): 네이버판 찾기 — 찾을 목록 상태, 최근 수집 도우미 기록, 찾아서 대기열에 들어간 기사
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db } = await import("./src/db.js");
const now = Date.now();
const f = (await db.doc("state/news_find_queue").get()).data() || {};
const it = f.items || [];
console.log("찾을 목록", it.length, "· 아직 안 물어봄", it.filter((x) => !x.asks).length, "· 1번", it.filter((x) => x.asks === 1).length, "· 2번", it.filter((x) => x.asks === 2).length, "· 3번(곧 뺌)", it.filter((x) => x.asks >= 3).length);
console.log("목록 예시:", it.slice(-6).map((x) => `[${x.asks}] ${x.q.slice(0, 30)}`).join(" | "));
const r = (await db.doc("state/ext_runs").get()).data() || {};
for (const x of (r.items || []).slice(0, 12)) {
  const at = x.at?.toDate?.() || new Date(0);
  const fl = (x.log || []).filter((l) => /네이버판|뉴스 댓글 대기열/.test(l));
  console.log("RUN", new Date(at.getTime() + 9 * 3600e3).toISOString().slice(11, 16), x.client, "|", x.naver, "|", fl.join(" / "));
}
const q = (await db.doc("state/news_cmt_queue").get()).data() || {};
const recent = (q.items || []).filter((x) => now - x.at < 3 * 3600e3);
const snaps = recent.length ? await db.getAll(...recent.map((x) => db.doc(`posts/${x.id}`)), { fieldMask: ["url", "title", "comments"] }) : [];
const via = snaps.filter((s) => s.exists && !/n\.news\.naver\.com/.test(s.data().url || ""));
console.log("최근 3시간 대기열에 들어간 기사", snaps.length, "· 그중 네이버판 찾기로 들어온 것", via.length);
for (const s of via.slice(0, 8)) console.log("FOUND", s.data().comments ?? "-", String(s.data().title).slice(0, 40));
