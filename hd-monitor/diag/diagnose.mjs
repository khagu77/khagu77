// 점검(읽기 전용) — 최근 14일 구글 뉴스 발송 글: 같은 기사 주소(구글 기사 id)로 원래 날짜 확인 (새 판단 그대로)
import { initializeApp } from "firebase-admin/app"; initializeApp();
const { db } = await import("./src/db.js");
const { norm } = await import("./src/keywords.js");
const q = await db.collection("posts").where("alertedAt", ">=", new Date(Date.now() - 14 * 86400e3)).get();
const rows = q.docs.map((d) => ({ id: d.id, ...d.data() })).filter((p) => p.via === "gnews");
const tkey = (t) => norm(String(t).replace(/\s+-\s+[^-]+$/, "")).replace(/[^0-9a-z가-힣]/g, "");
const gid = (u) => (String(u || "").match(/\/articles\/([\w-]+)/) || [])[1] || "";
const c = { drop: 0, ok: 0, mixed: 0, none: 0, sameId: 0 };
for (const [i, p] of rows.entries()) {
  if (i) await new Promise((r) => setTimeout(r, 700));
  try {
    const title = String(p.title).replace(/\s+-\s+[^-]+$/, "").replace(/["“”]/g, " ").trim().slice(0, 100);
    const r = await fetch(`https://news.google.com/rss/search?${new URLSearchParams({ q: `"${title}"`, hl: "ko", gl: "KR", ceid: "KR:ko" })}`, { signal: AbortSignal.timeout(8000) });
    const k = tkey(title), me = gid(p.url);
    const hits = ((await r.text()).match(/<item>[\s\S]*?<\/item>/g) || []).slice(0, 20).map((it) => ({ t: ((it.match(/<title>([^<]*)/) || [])[1] || "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'"), at: Date.parse((it.match(/<pubDate>([^<]*)/) || [])[1] || ""), id: gid((it.match(/<link>([^<]*)/) || [])[1]) })).filter((x) => x.at && k.length >= 8 && (tkey(x.t) === k || tkey(x.t).startsWith(k) || k.startsWith(tkey(x.t)) && tkey(x.t).length >= 12));
    if (!hits.length) { c.none++; continue; }
    const sent = p.alertedAt.toMillis();
    const same = hits.filter((x) => me && x.id === me).map((x) => x.at);
    if (same.length) c.sameId++;
    const at = same.length ? Math.min(...same) : Math.max(...hits.map((x) => x.at)), first = same.length ? at : Math.min(...hits.map((x) => x.at));
    const day = (x) => new Date(x + 9 * 3600e3).toISOString().slice(0, 10);
    if (sent - at > 3 * 86400e3) { c.drop++; console.log(" R 뺌", same.length ? "(같은 기사)" : "(모두 옛날)", day(at), "| 보낸 날", day(sent), "|", String(p.source).slice(0, 10), "|", String(p.title).slice(0, 36)); }
    else if (sent - first <= 3 * 86400e3) c.ok++;
    else { c.mixed++; console.log(" R 섞임", hits.map((x) => day(x.at)).join(","), "|", String(p.source).slice(0, 10), "|", String(p.title).slice(0, 36)); }
  } catch { c.none++; }
}
console.log(" R 구글 뉴스 발송", rows.length, JSON.stringify(c));
