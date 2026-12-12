// 점검(읽기 전용) — 옛 기사 3건에 새 판단(같은 기사 주소 · 같은 언론사 똑같은 옛 제목) 적용 결과
import { initializeApp } from "firebase-admin/app"; initializeApp();
const { db } = await import("./src/db.js");
const { norm } = await import("./src/keywords.js");
const gid = (u) => (String(u || "").match(/\/articles\/([\w-]+)/) || [])[1] || "";
const tkey = (t) => norm(String(t).replace(/\s+-\s+[^-]+$/, "")).replace(/[^0-9a-z가-힣]/g, "");
const now = Date.now();
const q = await db.collection("posts").where("alertedAt", ">=", new Date(Date.now() - 14 * 86400e3)).get();
for (const d of q.docs) { const p = d.data(); if (!/관악터널|양천소방서, 양천구|포터2 일렉트릭|남해고속도로\(순천-부산\)|가뭄 지원 가던/.test(p.title || "") || p.via !== "gnews") continue;
  const title = String(p.title).replace(/\s+-\s+[^-]+$/, "").replace(/["“”]/g, " ").trim().slice(0, 100);
  const r = await fetch(`https://news.google.com/rss/search?${new URLSearchParams({ q: `"${title}"`, hl: "ko", gl: "KR", ceid: "KR:ko" })}`, { signal: AbortSignal.timeout(8000) });
  const k = tkey(title), me = gid(p.url);
  const hits = ((await r.text()).match(/<item>[\s\S]*?<\/item>/g) || []).slice(0, 20).map((it) => ({ t: ((it.match(/<title>([^<]*)/) || [])[1] || "").replace(/&amp;/g, "&"), at: Date.parse((it.match(/<pubDate>([^<]*)/) || [])[1] || ""), id: gid((it.match(/<link>([^<]*)/) || [])[1]), src: ((it.match(/<source[^>]*>([^<]*)/) || [])[1] || "").trim() })).filter((x) => x.at && (tkey(x.t) === k || tkey(x.t).startsWith(k) || k.startsWith(tkey(x.t)) && tkey(x.t).length >= 12));
  const same = hits.filter((x) => x.id === me).map((x) => x.at);
  const src = String(p.source || "").replace(/\s+/g, "");
  const oldSame = !/^\s*[\[【]/.test(title) && hits.filter((x) => x.src.replace(/\s+/g, "") === src && tkey(x.t).startsWith(k) && now - x.at > 30 * 86400e3).map((x) => x.at);
  const sent = p.alertedAt.toMillis();
  const verdict = same.length && sent - Math.min(...same) > 3 * 86400e3 ? "뺌(같은 기사 옛 날짜)" : oldSame && oldSame.length ? "뺌(같은 언론사 옛 제목)" : hits.length && sent - Math.max(...hits.map((x) => x.at)) > 3 * 86400e3 ? "뺌(모두 옛날)" : "보냄/보류";
  console.log(" R", verdict, "|", p.source, "|", title.slice(0, 34), "| 결과", hits.map((x) => `${new Date(x.at).toISOString().slice(0, 10)}${x.id === me ? "*" : ""}:${x.src.slice(0, 8)}`).join(" "));
}
