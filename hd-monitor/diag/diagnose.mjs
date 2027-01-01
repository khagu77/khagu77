// 점검(읽기 전용): 다나와 기사 페이지에서 날짜가 어떻게 적혀 있나
const r = await fetch("https://auto.danawa.com/news/2860236?useOldData=y", { redirect: "follow", headers: { "User-Agent": "Mozilla/5.0" } });
const h = await r.text();
console.log(" R status", r.status, r.url, "len", h.length);
const re = /20\d{2}[.\-/]\s?\d{1,2}[.\-/]\s?\d{1,2}/g; let m, n = 0;
while ((m = re.exec(h)) && n < 8) { n++; console.log(" R ctx", JSON.stringify(h.slice(Math.max(0, m.index - 160), m.index + 30).replace(/\s+/g, " "))); }
for (const k of ["published", "datePublished", "regDate", "등록"]) { const i = h.indexOf(k); if (i >= 0) console.log(" R key", k, JSON.stringify(h.slice(Math.max(0, i - 80), i + 120).replace(/\s+/g, " "))); }
