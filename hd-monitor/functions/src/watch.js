// 감시: ① 이슈 급증 알림 ② 수집 중단 감시 (15분마다)
//  ① 수집할 때마다 이슈 글을 키(차종 · 이슈어 · 차종+이슈어)별로 시간·날짜 단위로 셈 → 최근 2시간이 평소보다 크게 많으면 카톡
//  ② 서버 수집 · PC 수집 도우미 · 채널별 새 글이 오래 끊기면 관리자 카톡 (다시 들어오면 '복구' 카톡)
import { db, getState, setState, getSettings, getSecrets } from "./db.js";
import { norm } from "./keywords.js";
import { SITE_URL } from "./alerts.js";

const BRAND = new Set(["현대", "현대차", "현대자동차", "제네시스", "hyundai", "genesis", "현기", "현기차"]);
const hourKey = (t) => new Date(t + 9 * 3600e3).toISOString().slice(0, 13).replace(/[-T]/g, ""); // YYYYMMDDHH (KST)
const dayKey = (t) => hourKey(t).slice(0, 8);
const kst = (t) => new Date(t + 9 * 3600e3).toISOString().slice(5, 16).replace("T", " ").replace("-", "/");

// 수집할 때마다: 채널별 마지막 새 글 시각 + 이슈 글 급증 집계
export async function noteCreated(created) {
  if (!created?.length) return;
  const now = Date.now();
  const st = await getState("watch");
  const last = st.last || {};
  for (const p of created) last[p.channel] = now;
  const keys = st.keys || {};
  const hk = hourKey(now), dk = dayKey(now);
  for (const p of created) {
    if (!(p.isIssue || p.must)) continue;
    // 현대차·제네시스가 확실한 글만: 차종명(3글자 이상) → 없으면 '현대차'·'제네시스'라고 적힌 글 ('현대'·'현기' 같은 애매한 말은 제외)
    const ts = (p.targets || []).map((t) => String(t)).filter((t) => !t.startsWith("관심:"));
    // 가장 구체적인 차종으로 ('아이오닉'보다 '아이오닉6')
    const model = ts.filter((t) => !BRAND.has(norm(t)) && norm(t).length >= 3).sort((a, b) => norm(b).length - norm(a).length)[0];
    const brand = ts.some((t) => /^제네시스$|^genesis$/i.test(norm(t))) ? "제네시스" : ts.some((t) => ["현대차", "현대자동차", "hyundai"].includes(norm(t))) ? "현대차" : "";
    const subject = model || brand;
    if (!subject) continue;
    // 품질·안전 이슈어만 (신차·서비스·역주행 같은 건 급증 알림 안 함)
    const kinds = [...new Set((p.kw || []).map(safetyKind).filter(Boolean))];
    if (!kinds.length) continue;
    const ks = [`s:${subject}`, ...kinds.map((k) => `sk:${subject}|${k}`)];
    for (const k of new Set(ks)) {
      const e = (keys[k] ||= { h: {}, d: {}, src: {} });
      e.h[hk] = (e.h[hk] || 0) + 1;
      e.d[dk] = (e.d[dk] || 0) + 1;
      const src = String(p.source || p.channel).slice(0, 24);
      e.src[hk] = [...new Set([...(e.src[hk] || []), src])].slice(0, 12);
      if (!e.t || e.t.length < 3) (e.t ||= []).push(String(p.title).slice(0, 70));
      e.last = now;
    }
  }
  // 정리: 시간 단위는 6시간 · 날짜 단위는 8일만 · 키는 600개까지
  const hCut = hourKey(now - 6 * 3600e3), dCut = dayKey(now - 8 * 86400e3);
  for (const [k, e] of Object.entries(keys)) {
    for (const h of Object.keys(e.h)) if (h < hCut) { delete e.h[h]; delete e.src[h]; }
    for (const d of Object.keys(e.d)) if (d < dCut) delete e.d[d];
    if (!Object.keys(e.d).length) delete keys[k];
    else if (!Object.keys(e.h).length) e.t = [];
  }
  const ks = Object.keys(keys);
  if (ks.length > 600) ks.sort((a, b) => (keys[a].last || 0) - (keys[b].last || 0)).slice(0, ks.length - 600).forEach((k) => delete keys[k]);
  await setState("watch", { ...st, last, keys });
}

const label = (k) => (k.startsWith("sk:") ? k.slice(3).replace("|", " + ") : k.slice(2));

// 품질·안전 이슈 종류 (급증 알림 대상) — 이슈어를 종류로 묶어 셈
const SAFETY = [
  ["화재", /화재|불이|불길|불타|불났|전소|폭발|연기/], ["급발진", /급발진|급가속|의도치/], ["돌진", /돌진/],
  ["끼임", /끼임|끼어|손가락/], ["시동꺼짐", /시동.*꺼|꺼짐/], ["에어백", /에어백/], ["브레이크·제동", /브레이크|제동|밀림/],
  ["리콜·결함", /리콜|결함|무상\s*수리|부품.*불량|불량.*부품|ICCU|레귤레이터|세타/i], ["누유·누수", /누유|누수/],
  ["사망·부상", /사망|부상/], ["판매·출고 중단", /판매\s*중단|출고\s*중단|인도\s*중단|생산\s*중단/], ["소송", /소송|가처분/],
];
export function safetyKind(kw) {
  const t = String(kw || "");
  for (const [name, re] of SAFETY) if (re.test(t)) return name;
  return "";
}

// 하루 확산: 오늘(KST) 건수가 8건 이상 · 지난 7일 하루 평균의 3배 + 2 이상 (차종+이슈 종류만 · 매체 수는 보지 않음)
//  예: 아이오닉6 라디에이터 냉각수 누수 — 2시간에 몰리지 않고 하루 10~40건씩 며칠 이어져 '2시간 급증'에 안 걸리던 문제
export function findDaySpikes(keys, now = Date.now(), cfg = {}) {
  const minN = Number(cfg.daySpikeMin) || 8;
  const today = dayKey(now);
  const out = [];
  for (const [k, e] of Object.entries(keys || {})) {
    if (!k.startsWith("sk:")) continue;
    const d = (i) => e.d?.[dayKey(now - i * 86400e3)] || 0;
    const srcs = [...new Set(Object.values(e.src || {}).flat())];
    const recent = d(0);
    const pastDays = Object.entries(e.d || {}).filter(([x]) => x < today);
    const base = pastDays.reduce((a, [, n]) => a + n, 0) / 7;
    // ① 오늘 하루에 몰림
    if (recent >= minN && pastDays.length >= 3 && recent >= base * 3 + 2) {
      out.push({ k, label: label(k), recent, base: Math.round(base * 10) / 10, srcs: srcs.slice(0, 5), titles: (e.t || []).slice(0, 3) });
      continue;
    }
    // ② 며칠째 이어짐: 최근 3일(오늘 포함) 매일 3건 이상 · 합 12건 이상 · 그 전 4~7일 전 하루 평균의 3배 + 2 이상
    //  (예: 하루 8~10건씩 사흘 이어진 아이오닉6 누수 — 하루로는 기준에 조금 못 미쳐도 알림)
    const last3 = [0, 1, 2].map(d);
    const sum3 = last3.reduce((a, b) => a + b, 0);
    const older = [3, 4, 5, 6, 7].map(d).reduce((a, b) => a + b, 0) / 5;
    if (Math.min(...last3.slice(1)) >= 3 && recent >= 2 && sum3 >= Math.max(12, minN + 4) && sum3 / 3 >= older * 3 + 2) {
      out.push({ k, label: label(k), recent: sum3, base: Math.round(older * 30) / 10, srcs: srcs.slice(0, 5), titles: (e.t || []).slice(0, 3), persist: true });
    }
  }
  return out.sort((a, b) => b.recent - a.recent).slice(0, 3);
}

// 급증 판단: 최근 2시간 건수가 평소(지난 7일 2시간 평균)의 4배 + 3건 이상이고, 6건 이상 · 매체 3곳 이상
export function findSpikes(keys, now = Date.now(), cfg = {}) {
  const minN = Number(cfg.spikeMin) || 6;
  const h0 = hourKey(now), h1 = hourKey(now - 3600e3);
  const today = dayKey(now);
  const out = [];
  for (const [k, e] of Object.entries(keys || {})) {
    if (!k.startsWith("s:") && !k.startsWith("sk:")) continue; // 예전 방식(차종 없는 단어) 집계는 무시
    const recent = (e.h[h0] || 0) + (e.h[h1] || 0);
    if (recent < minN) continue;
    const srcs = new Set([...(e.src[h0] || []), ...(e.src[h1] || [])]);
    if (srcs.size < 3) continue;
    const pastDays = Object.entries(e.d).filter(([d]) => d < today);
    // 쌓인 날이 3일 안 되면 '평소'를 믿기 어려워 더 엄격하게 (10건 이상 · 매체 4곳 이상)
    if (pastDays.length < 3 && (recent < Math.max(minN, 10) || srcs.size < 4)) continue;
    const base = pastDays.reduce((a, [, n]) => a + n, 0) / (7 * 12); // 지난 7일 2시간 평균
    if (recent < base * 4 + 3) continue;
    out.push({ k, label: label(k), recent, base: Math.round(base * 10) / 10, srcs: [...srcs].slice(0, 5), titles: (e.t || []).slice(0, 3) });
  }
  // 차종+이슈어 조합을 먼저, 같은 내용은 하나만
  const seen = new Set();
  return out.sort((a, b) => (b.k.startsWith("sk:") - a.k.startsWith("sk:")) || b.recent - a.recent)
    .filter((x) => { const subj = x.k.slice(x.k.indexOf(":") + 1).split("|")[0]; if (seen.has(subj)) return false; seen.add(subj); return true; }).slice(0, 3);
}

// 카톡 카드: 맨 위 색 띠(이슈 급증 = 빨강 · 수집 상태 = 회색) + 제목 + 설명 + 버튼 (카드가 안 되면 글자 메시지)
const card = (site, band, title, desc, link, btn) => ({
  object_type: "feed",
  content: { title: title.slice(0, 120), description: desc.slice(0, 200), image_url: `${site}/img/kakao/${band}.jpg?v=11`, image_width: 800, image_height: 400, link: { web_url: link, mobile_web_url: link } },
  buttons: [{ title: btn, link: { web_url: link, mobile_web_url: link } }],
});
async function sendTo(roleFilter, text, link, log, cardObj = null) {
  const { kakaoSend, kakaoSendCard } = await import("./kakao.js");
  const secrets = await getSecrets();
  if (!secrets.kakaoRestKey) return 0;
  const q = await db.collection("users").where("status", "==", "active").get();
  let n = 0;
  for (const d of q.docs) {
    const u = d.data();
    if (!u.kakaoConnected || !roleFilter(u)) continue;
    try { if (cardObj) await kakaoSendCard(d.id, cardObj, text.slice(0, 200), link, secrets); else await kakaoSend(d.id, text.slice(0, 200), link, secrets, "시스템 열기"); n++; } catch (e) { log.push(`감시 알림 실패 (${u.name || u.email}): ${e.message}`.slice(0, 120)); }
  }
  return n;
}

// 15분마다
export async function runWatch(log = []) {
  const settings = await getSettings();
  const cfg = settings.watch || {};
  const site = SITE_URL;
  const now = Date.now();
  const st = await getState("watch");
  const alerted = st.alerted || {};

  // ① 이슈 급증
  if (cfg.spike !== false) {
    // 2시간 급증 + 하루 확산(며칠에 걸쳐 하루 수십 건으로 번지는 이슈 · 한 동호회에서만 나와도)
    const all = [...findSpikes(st.keys, now, cfg).map((x) => ({ ...x, span: "2시간" })), ...findDaySpikes(st.keys, now, cfg).map((x) => ({ ...x, span: x.persist ? "3일" : "하루", day: true }))].map((x) => ({ ...x, when: x.persist ? "최근 3일 연속" : x.day ? "오늘" : "최근 2시간" }));
    for (const s of all) {
      const key = `${s.day ? "spikeday" : "spike"}:${s.k}`;
      if (alerted[key] && now - alerted[key] < (s.day ? 24 : 12) * 3600e3) continue; // 같은 급증은 12시간(하루 확산은 24시간)에 한 번
      if (s.day && alerted[`spike:${s.k}`] && now - alerted[`spike:${s.k}`] < 12 * 3600e3) continue; // 방금 2시간 급증으로 알린 건 또 안 알림
      alerted[key] = now;
      const text = `⚠️ 이슈 ${s.day ? "확산" : "급증"}: ${s.label}\n${s.when} ${s.recent}건 (평소 ${s.span} ${s.base}건)\n매체: ${s.srcs.join(", ")}\n${s.titles.map((t) => `· ${t}`).join("\n")}`;
      // 화면 플로팅 알림용 (최근 24시간 · 10건까지)
      const sp = { id: `${s.k}@${now}`, label: s.label, recent: s.recent, base: s.base, srcs: s.srcs, titles: s.titles, q: s.label.replace(" + ", " "), at: new Date(now) };
      const cur = ((await db.doc("status/main").get()).data()?.spikes || []).filter((x) => /^sk?:/.test(String(x.id)) && now - (x.at?.toMillis?.() || +new Date(x.at)) < 24 * 3600e3);
      await db.doc("status/main").set({ spikes: [sp, ...cur].slice(0, 10) }, { merge: true });
      const link = `${site}/#/posts/all?q=${encodeURIComponent(sp.q)}&period=24h&sort=collectedAt&issue=1`;
      const c = card(site, "spike", `⚠️ ${s.label}`, [`${s.when} ${s.recent}건 · 평소 ${s.span} ${s.base}건`, `매체: ${s.srcs.join(", ")}`, ...s.titles.slice(0, 2).map((t) => `· ${t}`)].join("\n"), link, "관련 글 보기");
      const n = await sendTo((u) => u.alertOn !== false, text, link, log, c);
      // 폰 푸시 (등록한 기기 · 빨간 아이콘 · 누를 때까지 남김)
      try {
        const users = await db.collection("users").where("status", "==", "active").get();
        const msg = { title: `🚨 이슈 ${s.day ? "확산" : "급증"} · ${s.label}`, body: [`${s.when} ${s.recent}건 (평소 ${s.span} ${s.base}건)`, ...s.titles.slice(0, 2).map((t) => `· ${t}`)].join("\n"), url: link, tag: `spike-${s.k}`, icon: "/img/app-spike-192.png?v=4", urgent: true };
        const r = await (await import("./webpush.js")).sendToUsers(Object.fromEntries(users.docs.filter((d) => d.data().alertOn !== false).map((d) => [d.id, [msg]])));
        if (r.devices) log.push(`이슈 급증 폰 알림: 기기 ${r.devices}대`);
      } catch (e) { log.push(`이슈 급증 폰 알림 실패: ${e.message}`.slice(0, 120)); }
      log.push(`이슈 급증 알림: ${s.label} ${s.recent}건 (평소 ${s.base}) → ${n}명`);
    }
  }

  // ①-2 새로 번지는 품질 이슈 낱말 찾기 → 이슈어·우선 검색어 자동 추가 (trend.js)
  try { const { runTrend } = await import("./trend.js"); await runTrend(log); } catch (e) { log.push(`새 이슈 감지 오류: ${e.message}`.slice(0, 120)); }

  // ①-3 오류 반복 감시 → 관리자 카톡 (언제 자동 점검이 고쳐 배포하는지까지)
  if (cfg.errors !== false) { try { await watchErrors(settings, site, now, log); } catch (e) { log.push(`오류 감시 실패: ${e.message}`.slice(0, 120)); } }

  // ② 수집 중단 감시 (관리자에게)
  if (cfg.health !== false) {
    const status = (await db.doc("status/main").get()).data() || {};
    const hourNow = new Date(now + 9 * 3600e3).getUTCHours();
    const night = hourNow >= 1 && hourNow < 7; // 새벽엔 글이 적어 채널 0건 감시는 쉼
    const toMs = (t) => (t?.toMillis ? t.toMillis() : t ? +new Date(t) : 0);
    const checks = [];
    const srv = toMs(status.lastRun?.at);
    checks.push({ key: "server", name: "서버 수집(5분마다)", stale: !srv || now - srv > 30 * 60e3, since: srv });
    const ext = toMs(status.extLast?.at);
    if (cfg.ext !== false) checks.push({ key: "ext", name: "PC 수집 도우미", stale: !ext || now - ext > 60 * 60e3, since: ext });
    // 새 글 '저장'이 끊긴 시간 기준 — 커뮤니티는 현대차 관련 글만 저장해서 밤에는 하루 가까이 없을 수 있어 넉넉하게
    const LIMIT = { news: 3, youtube: 8, cafe: 6, blog: 6, bobae: 16, clien: 24, ppomppu: 16 }; // 시간
    // 보배·클리앙은 서버가 게시판 목록을 '읽는 것' 자체가 1시간 넘게 실패하면 바로 알림 (진짜 고장)
    const okAt = ((await db.doc("state/community_seen").get()).data() || {})._ok || {};
    for (const [ch, nm] of [["bobae", "보배드림 게시판 읽기"], ["clien", "클리앙 게시판 읽기"]]) {
      if (okAt[ch]) checks.push({ key: `read:${ch}`, name: nm, stale: now - okAt[ch] > 60 * 60e3, since: okAt[ch] });
    }
    for (const [ch, h] of Object.entries(LIMIT)) {
      const t = (st.last || {})[ch];
      if (!t) continue; // 한 번도 안 들어온 채널은 감시 안 함
      checks.push({ key: `ch:${ch}`, name: `${{ news: "언론", youtube: "유튜브", cafe: "동호회", blog: "블로그", bobae: "보배드림", clien: "클리앙", ppomppu: "뽐뿌" }[ch]} 새 글`, stale: !night && now - t > h * 3600e3, since: t });
    }
    const down = [], up = [];
    for (const c of checks) {
      const key = `health:${c.key}`;
      if (c.stale && !alerted[key]) { alerted[key] = now; down.push(c); }
      else if (!c.stale && alerted[key]) { delete alerted[key]; up.push(c); }
    }
    if (down.length) {
      const text = `🚨 수집 멈춤 감지\n${down.map((c) => `· ${c.name}: ${c.since ? `${kst(c.since)} 이후 없음` : "기록 없음"}`).join("\n")}${down.some((c) => c.key === "ext") ? "\nPC가 켜져 있고 크롬 수집 도우미가 켜져 있는지 확인해 주세요" : ""}`;
      const c = card(site, "health", "🚨 수집 멈춤 감지", [...down.map((c) => `· ${c.name}: ${c.since ? `${kst(c.since)} 이후 없음` : "기록 없음"}`), ...(down.some((c) => c.key === "ext") ? ["PC · 크롬 수집 도우미가 켜져 있는지 확인해 주세요"] : [])].join("\n"), `${site}/#/settings/status`, "수집 현황 보기");
      const n = await sendTo((u) => u.role === "admin", text, `${site}/#/settings/status`, log, c);
      log.push(`수집 멈춤 알림: ${down.map((c) => c.name).join(", ")} → ${n}명`);
    }
    if (up.length) {
      const text = `✅ 수집 다시 정상\n${up.map((c) => `· ${c.name}`).join("\n")}`;
      await sendTo((u) => u.role === "admin", text, `${site}/#/settings/status`, log, card(site, "health", "✅ 수집 다시 정상", up.map((c) => `· ${c.name}`).join("\n"), `${site}/#/settings/status`, "수집 현황 보기"));
      log.push(`수집 복구: ${up.map((c) => c.name).join(", ")}`);
    }
    await db.doc("status/main").set({ watch: { at: new Date(now), down: Object.keys(alerted).filter((k) => k.startsWith("health:")).map((k) => k.slice(7)) } }, { merge: true });
  }
  await setState("watch", { ...(await getState("watch")), alerted });
  return log;
}

// ── 오류 반복 감시 ──
//  최근 1시간 수집 기록(서버 5분 수집 · PC 수집 도우미)에 같은 오류가 2번 넘게 나오면 관리자에게 카톡
//  → 매시간 도는 자동 점검(Claude Code 예약 작업)이 state/errwatch 를 읽고 원인을 고쳐 테스트 통과 시 배포 · 결과 보고
//  외부 서비스가 잠깐 붐빈 것(Gemini 503·429 등)과 이미 다른 길로 처리되는 것은 셈하지 않음
const ERR_RE = /오류|실패|rror|INVALID|막힘|denied|not a function|undefined|Cannot /;
const ERR_SKIP = /Gemini 503|과부하|high demand|최종 검수 건너뜀|폰 알림 실패|자동 고도화 알림 실패|\b429\b|\b503\b|붐빔|한도|카톡 발송 실패|알림 실패 \(/;
export const errKey = (l) => String(l).replace(/\d+/g, "#").replace(/\s+/g, " ").trim().slice(0, 70);
export function repeatedErrors(lines, min = 2) {
  const m = new Map();
  for (const l of lines) {
    if (!ERR_RE.test(l) || ERR_SKIP.test(l)) continue;
    const k = errKey(l);
    const e = m.get(k) || { k, n: 0, sample: String(l).slice(0, 160) };
    e.n++; m.set(k, e);
  }
  return [...m.values()].filter((e) => e.n >= min).sort((a, b) => b.n - a.n);
}
// 자동 점검 예약 작업이 도는 분(매시간 · KST) — 예약 작업을 바꾸면 settings.watch.autoFixMinute 로 맞춤
export const AUTO_FIX_MINUTE = 8; // 예약 작업: 매시간 8분 (KST)
export function nextFixAt(now, minute = AUTO_FIX_MINUTE) {
  const d = new Date(now); d.setUTCSeconds(0, 0); d.setUTCMinutes(minute);
  if (d.getTime() <= now + 60e3) d.setTime(d.getTime() + 3600e3);
  return d.getTime();
}
const hm = (t) => new Date(t + 9 * 3600e3).toISOString().slice(11, 16);
async function watchErrors(settings, site, now, log) {
  const tms = (r) => r.at?.toMillis?.() || +new Date(r.at || 0);
  const st = await getState("errwatch");
  const since = st.lastCheck || now - 15 * 60e3;
  const lines = [], fresh0 = [];
  for (const k of ["runs", "ext_runs"]) for (const r of (await getState(k)).items || []) {
    const t = tms(r);
    if (now - t >= 3600e3) continue;
    for (const l of r.log || []) { lines.push(String(l)); if (t > since) fresh0.push(String(l)); }
  }
  const items = st.items || [];
  const fresh = [];
  const seenNew = new Map(repeatedErrors(fresh0, 1).map((e) => [e.k, e.n]));
  // 1시간 안에 2번 넘게 났고, 지난 감시 뒤에도 또 난 오류만 (이미 고친 옛 기록을 다시 세서 알리던 문제)
  for (const e of repeatedErrors(lines)) {
    const add = seenNew.get(e.k) || 0;
    if (!add) continue;
    let it = items.find((x) => x.k === e.k);
    if (!it) { it = { k: e.k, n: 0, sample: e.sample, first: now }; items.push(it); }
    it.n = (it.n || 0) + add; it.last = now; it.sample = e.sample;
    if (it.fixedAt) { it.reopened = now; delete it.fixedAt; }
    if (!it.alertedAt || now - it.alertedAt > 6 * 3600e3) { it.alertedAt = now; fresh.push(it); }
  }
  // 1시간 넘게 다시 안 나면 '고침'으로 닫음
  for (const it of items) if (!it.fixedAt && now - (it.last || 0) > 3600e3) it.fixedAt = now;
  await setState("errwatch", { items: items.filter((x) => now - x.last < 7 * 86400e3).slice(-50), lastCheck: now });
  if (!fresh.length) return;
  const at = nextFixAt(now, Number(settings.watch?.autoFixMinute ?? AUTO_FIX_MINUTE));
  const text = [`🛠 시스템 오류 감지 (최근 1시간 반복)`, ...fresh.slice(0, 3).map((x) => `· ${x.sample.slice(0, 70)}`), `→ ${hm(at)} 자동 점검에서 원인을 찾아 고치고 배포한 뒤 결과를 알려 드려요`].join("\n");
  const n = await sendTo((u) => u.role === "admin" && u.alertOn !== false, text, `${site}/#/dashboard`, log);
  log.push(`오류 반복 알림: ${fresh.length}종 → 관리자 ${n}명 (자동 점검 ${hm(at)})`);
}
