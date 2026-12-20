// 점검(읽기 전용) — state/trend 문서 크기·구성 + 도우미 기록의 '새 이슈 집계 오류' 전문
import { initializeApp } from "firebase-admin/app"; initializeApp();
const { getState } = await import("./src/db.js");
const st = await getState("trend");
const sz = (v) => Buffer.byteLength(JSON.stringify(v ?? null));
console.log(" R 전체", sz(st), "바이트 | 키", Object.keys(st).join(","));
for (const [k, v] of Object.entries(st)) console.log(" R  ", k, sz(v), Array.isArray(v) ? `배열 ${v.length}` : v && typeof v === "object" ? `맵 ${Object.keys(v).length}` : typeof v);
const w = st.wj ? JSON.parse(st.wj) : {};
const ws = Object.entries(w).map(([t, e]) => [t, sz(e)]).sort((a, b) => b[1] - a[1]);
console.log(" R 낱말", ws.length, "개 | 평균", Math.round(ws.reduce((a, [, n]) => a + n, 0) / (ws.length || 1)), "바이트 | 큰 것", ws.slice(0, 5).map(([t, n]) => `${t}:${n}`).join(" "));
const e0 = w[ws[0]?.[0]] || {};
console.log(" R 큰 낱말 구성", Object.entries(e0).map(([k, v]) => `${k}:${sz(v)}`).join(" "));
for (const r of (await getState("ext_runs")).items || []) for (const l of r.log || []) if (/새 이슈 집계/.test(l)) console.log(" R 오류전문", String(l).slice(0, 400));
for (const r of (await getState("runs")).items || []) for (const l of r.log || []) if (/새 이슈 집계/.test(l)) console.log(" R 서버오류전문", String(l).slice(0, 400));
