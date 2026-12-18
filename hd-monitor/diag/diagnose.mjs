// 점검(읽기 전용): 오늘 '더 뉴 싼타페 가격' 언론 기사가 왜 안 잡혔는지
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, getSettings } = await import("./src/db.js");
const { Timestamp } = await import("firebase-admin/firestore");
const { buildContext, classify } = await import("./src/classify.js");
const ctx = buildContext(await getSettings());
const q = await db.collection("posts").where("collectedAt", ">=", Timestamp.fromMillis(Date.now() - 14 * 3600e3)).get();
let n = 0;
for (const d of q.docs) { const p = d.data(); if (!/싼타페/.test(p.title || "")) continue; n++;
  console.log(" R 글", p.channel, "| 이슈", !!p.isIssue, "| cats", JSON.stringify(p.cats), "| kw", JSON.stringify(p.kw), "|", String(p.title).slice(0, 70)); }
console.log(" R 14시간 싼타페 글", n, "건 / 전체", q.size);
for (const title of ["현대차, '더 뉴 싼타페' 가격 공개…3,650만원부터", "더 뉴 싼타페 판매 가격 확정, 사전계약 시작", "현대차 더 뉴 싼타페 사전계약 돌입…하이브리드 4천만원대"]) {
  const r = classify({ channel: "news", title, desc: "현대자동차가 18일 중형 SUV 더 뉴 싼타페의 사전계약을 시작하고 가격을 공개했다.", url: "https://n.news.naver.com/x", publishedAt: new Date().toISOString(), requireMatch: true }, ctx);
  console.log(" R 분류", title, "→", r ? `이슈 ${r.isIssue} · kw ${JSON.stringify(r.kw)} · grp ${JSON.stringify(r.kwGroups)} · targets ${JSON.stringify(r.targets)}` : "저장 안 함(null)");
}
const runs = (await db.doc("state/runs").get()).data()?.items || [];
for (const r of runs.slice(0, 3)) console.log(" R 수집", r.at?.toDate?.().toISOString(), "| 가져옴", r.fetched, "| 저장", r.created, "|", (r.log || []).filter((l) => /뉴스|naver|news|gnews/i.test(l)).join(" / ").slice(0, 300));
const ns = (await getSettings()).groups?.filter?.((g) => /newcar|신차/.test(g.id || g.name || "")) || [];
console.log(" R 신차 그룹", JSON.stringify(ns.map((g) => ({ id: g.id, name: g.name, issue: g.issue, kw: String(g.rules || g.keywords || "").slice(0, 200) }))));
