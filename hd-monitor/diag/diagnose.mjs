// 점검(읽기 전용) — 최근 14일 카톡 발송 글: 원문 작성일과 저장 날짜 비교 (옛 글이 새 글로 간 경로 찾기)
import { initializeApp } from "firebase-admin/app"; initializeApp();
const { db } = await import("./src/db.js");
const { previewUrl } = await import("./src/preview.js");
const q = await db.collection("posts").where("collectedAt", ">=", new Date(Date.now() - 14 * 86400e3)).where("alerted", "==", true).get();
const rows = q.docs.map((d) => ({ id: d.id, ...d.data() }));
const by = {};
for (const p of rows) { const k = `${p.channel}/${p.via || "-"}`; by[k] = by[k] || { n: 0, nodate: 0 }; by[k].n++; if (!p.postedAt) by[k].nodate++; }
console.log(" R 발송", rows.length, "| 경로별", JSON.stringify(by));
let old = 0, chk = 0, fail = 0;
const ts = (x) => x?.toMillis?.() || 0;
await Promise.all(rows.filter((p) => /^https?:/.test(p.url || "") && !/news\.google\./.test(p.url)).map(async (p, i) => {
  await new Promise((r) => setTimeout(r, (i % 40) * 150));
  try {
    const pv = await previewUrl(p.url); chk++;
    const at = pv?.postedAt ? Date.parse(pv.postedAt) : 0;
    if (!at) { fail++; return; }
    const sent = ts(p.alertedAt) || ts(p.collectedAt);
    if (sent - at > 2 * 86400e3) { old++; console.log(" R 옛글", new Date(at).toISOString().slice(0, 10), "| 저장", p.postedAt ? new Date(ts(p.postedAt)).toISOString().slice(0, 16) : "없음", "|", p.channel, p.via, "|", String(p.source).slice(0, 14), "|", String(p.title).slice(0, 40)); }
  } catch { fail++; }
}));
const g = rows.filter((p) => /news\.google\./.test(p.url || ""));
console.log(" R 확인", chk, "| 날짜 못 읽음", fail, "| 2일 넘은 옛 글", old, "| 구글 뉴스(원문 확인 불가)", g.length);
for (const p of g) console.log(" R   gnews", new Date(ts(p.postedAt)).toISOString().slice(0, 16), "|", String(p.source).slice(0, 12), "|", String(p.title).slice(0, 44));
