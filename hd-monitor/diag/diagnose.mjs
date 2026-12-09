// 점검(읽기 전용) — 새 도메인 인증서 확인
const h = "im.linesquare.kr";
try { const r = await fetch(`https://${h}/`, { redirect: "manual" }); const t = await r.text(); console.log(" R HTTPS", r.status, /<title>([^<]*)/.exec(t)?.[1] || t.slice(0, 80).replace(/\s+/g, " ")); } catch (e) { console.log(" R HTTPS err", e.cause?.code || e.message); }
