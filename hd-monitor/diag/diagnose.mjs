// 점검(읽기 전용) — 최근 14일 구글 뉴스로 보낸 알림에 새 확인(제목 정확 검색 → 원래 날짜)을 돌려 보기
import { initializeApp } from "firebase-admin/app"; initializeApp();
const { db } = await import("./src/db.js");
const { norm } = await import("./src/keywords.js");
const q = await db.collection("posts").where("alertedAt", ">=", new Date(Date.now() - 14 * 86400e3)).get();
const rows = q.docs.map((d) => ({ id: d.id, ...d.data() })).filter((p) => p.via === "gnews");
const tkey = (t) => norm(String(t).replace(/\s+-\s+[^-]+$/, "")).replace(/[^0-9a-z가-힣]/g, "");
let found = 0, old = 0, none = 0;
for (const [i, p] of rows.entries()) {
  if (i) await new Promise((r) => setTimeout(r, 700));
  try {
    const title = String(p.title).replace(/\s+-\s+[^-]+$/, "").replace(/["“”]/g, " ").trim().slice(0, 100);
    const r = await fetch(`https://news.google.com/rss/search?${new URLSearchParams({ q: `"${title}"`, hl: "ko", gl: "KR", ceid: "KR:ko" })}`, { signal: AbortSignal.timeout(8000) });
    const k = tkey(title);
    const ats = ((await r.text()).match(/<item>[\s\S]*?<\/item>/g) || []).slice(0, 20).map((it) => ({ t: ((it.match(/<title>([^<]*)/) || [])[1] || "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'"), at: Date.parse((it.match(/<pubDate>([^<]*)/) || [])[1] || "") })).filter((x) => x.at && k.length >= 8 && (tkey(x.t) === k || tkey(x.t).startsWith(k) || k.startsWith(tkey(x.t)) && tkey(x.t).length >= 12)).map((x) => x.at);
    if (!ats.length) { none++; continue; }
    found++;
    const at = Math.min(...ats), sent = p.alertedAt.toMillis();
    if (sent - at > 3 * 86400e3) { old++; console.log(" R 옛 기사", new Date(at).toISOString().slice(0, 10), "| 보낸 날", new Date(sent).toISOString().slice(0, 10), "|", String(p.source).slice(0, 10), "|", String(p.title).slice(0, 40)); }
  } catch { none++; }
}
console.log(" R 구글 뉴스 발송", rows.length, "| 같은 제목 찾음", found, "| 못 찾음", none, "| 3일 넘은 옛 기사", old);
