// 점검(읽기 전용) — 새 도메인 연결 상태 확인
import dns from "node:dns/promises";
const h = "im.linesquare.kr";
try { console.log(" R CNAME", JSON.stringify(await dns.resolveCname(h))); } catch (e) { console.log(" R CNAME err", e.code); }
try { console.log(" R A", JSON.stringify(await dns.resolve4(h))); } catch (e) { console.log(" R A err", e.code); }
try { const r = await fetch(`https://${h}/`, { redirect: "manual" }); const t = await r.text(); console.log(" R HTTPS", r.status, /<title>([^<]*)/.exec(t)?.[1] || t.slice(0, 80).replace(/\s+/g, " ")); } catch (e) { console.log(" R HTTPS err", e.cause?.code || e.message); }
