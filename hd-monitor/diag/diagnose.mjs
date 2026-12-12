// 점검(읽기 전용) — 옛 기사 3건의 구글 뉴스 정확 검색 결과(날짜·기사 id) 자세히
import { initializeApp } from "firebase-admin/app"; initializeApp();
const { db } = await import("./src/db.js");
const gid = (u) => (String(u || "").match(/\/articles\/([\w-]+)/) || [])[1] || "";
const q = await db.collection("posts").where("alertedAt", ">=", new Date(Date.now() - 14 * 86400e3)).get();
for (const d of q.docs) { const p = d.data(); if (!/관악터널|양천소방서, 양천구|포터2 일렉트릭/.test(p.title || "") || p.via !== "gnews") continue;
  const title = String(p.title).replace(/\s+-\s+[^-]+$/, "").trim();
  const r = await fetch(`https://news.google.com/rss/search?${new URLSearchParams({ q: `"${title}"`, hl: "ko", gl: "KR", ceid: "KR:ko" })}`, { signal: AbortSignal.timeout(8000) });
  const body = await r.text();
  console.log(" R", r.status, title.slice(0, 30), "| 내 id", gid(p.url).slice(0, 24), "| 글 수", (body.match(/<item>/g) || []).length);
  for (const it of (body.match(/<item>[\s\S]*?<\/item>/g) || []).slice(0, 5)) console.log(" R   ", new Date((it.match(/<pubDate>([^<]*)/) || [])[1]).toISOString().slice(0, 10), gid((it.match(/<link>([^<]*)/) || [])[1]).slice(0, 24), ((it.match(/<title>([^<]*)/) || [])[1] || "").slice(0, 30));
}
