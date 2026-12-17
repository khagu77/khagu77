// 자동 점검(읽기 전용): 오류 반복 감시 기록 · 최근 3시간 수집 기록 오류 · 자가 점검 경고 — 매시간 자동 점검 예약 작업이 읽음
//  실행: Diagnose hd-monitor 워크플로를 script=errors.mjs 로 수동 실행 (커밋 없이)
import { initializeApp } from "firebase-admin/app";
initializeApp();
const { db, getState } = await import("./src/db.js");
const now = Date.now();
const kst = (t) => (t ? new Date((t.toMillis ? t.toMillis() : +new Date(t)) + 9 * 3600e3).toISOString().slice(5, 16).replace("T", " ") : "-");
const ew = await getState("errwatch");
console.log(" R 오류감시 마지막", kst(ew.lastCheck));
for (const x of ew.items || []) console.log(" R 오류", x.fixedAt ? "고침" : "열림", "| 처음", kst(x.first), "| 마지막", kst(x.last), "| 횟수", x.n, "| 알림", kst(x.alertedAt), "|", x.sample);
const tms = (r) => r.at?.toMillis?.() || +new Date(r.at || 0);
for (const [k, nm] of [["runs", "서버"], ["ext_runs", "도우미"]]) {
  const m = new Map();
  for (const r of (await getState(k)).items || []) if (now - tms(r) < 3 * 3600e3) for (const l of r.log || []) if (/오류|실패|rror|INVALID|막힘|denied|undefined|Cannot /.test(l)) { const key = String(l).replace(/\d+/g, "#").slice(0, 90); const e = m.get(key) || { n: 0, l, at: tms(r) }; e.n++; m.set(key, e); }
  for (const e of m.values()) console.log(" R 기록", nm, "| 횟수", e.n, "| 마지막", kst(e.at), "|", String(e.l).slice(0, 200));
}
const sc = (await db.doc("status/main").get()).data()?.selfCheck || {};
for (const x of (sc.items || []).filter((x) => x.level !== "ok")) console.log(" R 자가점검", x.level, x.key, "|", String(x.msg || x.text || JSON.stringify(x)).slice(0, 200));
// 오류 감시가 멈췄는지 (15분마다 돌아야 함) + 서버 로그의 시간 초과·메모리 초과·오류 (실행 기록에 안 남는 것)
if (now - (ew.lastCheck || 0) > 35 * 60e3) console.log(" R 경고 오류 감시가", Math.round((now - (ew.lastCheck || 0)) / 60e3), "분째 안 돎 (watch 함수 확인 필요)");
try {
  const { GoogleAuth } = await import("google-auth-library");
  const c = await new GoogleAuth({ scopes: ["https://www.googleapis.com/auth/logging.read"] }).getClient();
  const since = new Date(now - 3 * 3600e3).toISOString();
  const r = await c.request({ url: "https://logging.googleapis.com/v2/entries:list", method: "POST", data: { resourceNames: ["projects/linesquare--monitor"], filter: `timestamp>="${since}" AND (severity>=ERROR OR textPayload:"timeout" OR textPayload:"memory limit" OR textPayload:"Function execution took")`, orderBy: "timestamp desc", pageSize: 200 } });
  const m = new Map();
  for (const e of r.data.entries || []) {
    const fn = e.resource?.labels?.function_name || e.resource?.labels?.service_name || "?";
    const msg = String(e.textPayload || e.jsonPayload?.message || e.protoPayload?.status?.message || "").replace(/\s+/g, " ");
    if (/finished with status code: 200|status: 'ok'/.test(msg)) continue;
    const key = fn + "|" + msg.replace(/\d+/g, "#").slice(0, 80);
    const x = m.get(key) || { fn, msg, n: 0, at: e.timestamp }; x.n++; m.set(key, x);
  }
  for (const x of m.values()) console.log(" R 서버로그", x.fn, "| 횟수", x.n, "| 마지막", kst(x.at), "|", x.msg.slice(0, 180));
  if (!m.size) console.log(" R 서버로그 3시간 오류 없음");
  // 메모리 한도 초과 (유튜브 분석 시스템 등): 24시간·7일 횟수 → 자주면 '한도 올리기 권장' (설정은 바꾸지 않고 알리기만)
  const r7 = await c.request({ url: "https://logging.googleapis.com/v2/entries:list", method: "POST", data: { resourceNames: ["projects/linesquare--monitor"], filter: `timestamp>="${new Date(now - 7 * 864e5).toISOString()}" AND textPayload:"Memory limit of"`, orderBy: "timestamp desc", pageSize: 500 } });
  const mem = {};
  // 유튜브 분석 시스템은 12-17 09:24 동시 처리 16→4로 바꿈 → 그 뒤 것만 세서 효과를 봄
  const CHANGED = { "hyundai-youtube-monitor": Date.parse("2026-12-17T00:24:00Z") };
  for (const e of r7.data.entries || []) {
    if (Date.parse(e.timestamp) < (CHANGED[e.resource?.labels?.service_name] || 0)) continue;
    const fn = e.resource?.labels?.service_name || e.resource?.labels?.function_name || "?";
    const x = mem[fn] || (mem[fn] = { d1: 0, d7: 0, days: new Set(), limit: (String(e.textPayload).match(/of (\d+) MiB/) || [])[1] });
    x.d7++; x.days.add(kst(e.timestamp).slice(0, 5));
    if (now - Date.parse(e.timestamp) < 864e5) x.d1++;
  }
  if (!Object.keys(mem).length) console.log(" R 메모리초과 없음 (유튜브 분석 시스템은 12-17 09:24 동시 처리 4로 바꾼 뒤 기준)");
  for (const [fn, x] of Object.entries(mem)) console.log(" R 메모리초과", fn, "| 24시간", x.d1, "| 7일", x.d7, `(${x.days.size}일)`, "| 한도", x.limit, "MiB", x.d1 >= 3 || x.days.size >= 3 ? "| ⚠ 한도 올리기 권장" : "| 지켜보는 중");
} catch (e) { console.log(" R 서버로그 못 읽음", String(e.message).slice(0, 120)); }
console.log(" R 끝");
