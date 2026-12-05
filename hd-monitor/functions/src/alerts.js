// 알림: 알림 그룹 키워드가 걸린 새 글 → 제목 유사도 80% 이상이면 대표 1건만 → 알림 켠 담당자 모두에게 카카오톡
import { db, getState, setState } from "./db.js";
import { CHANNELS, DEFAULT_SETTINGS } from "./defaults.js";
import { parseRules, matchRules, norm } from "./keywords.js";
import { kakaoSend, kakaoSendCard } from "./kakao.js";
import { findSimilar } from "./similarity.js";
import { kstParts } from "./util.js";
import { modelsIn } from "./classify.js";

export const SITE_URL = "https://hd-issue-monitor.web.app";
// 카톡 '게시물 보기': 우리 사이트 /go?id=글ID → 서버가 저장된 원문 주소로 바로 이동 (아무 주소로나 넘기지 않음)
export const goLink = (site, url, id) => (id ? `${site}/go?id=${encodeURIComponent(id)}` : `${site}/go.html?u=${encodeURIComponent(url)}`);

// 작성 일시 '2026/11/29 13:19' (한국 시각) — 작성 시각을 모르면 수집 시각
export function alertWhen(p) {
  const toD = (v) => (v?.toDate ? v.toDate() : v instanceof Date ? v : v ? new Date(v) : null);
  const d = toD(p.postedAt) || toD(p.time) || toD(p.collectedAt);
  if (!d || isNaN(d)) return "";
  const k = new Date(d.getTime() + 9 * 3600e3).toISOString();
  return `${k.slice(0, 10).replace(/-/g, "/")} ${k.slice(11, 16)}`;
}

// 사고 종류 아이콘 (제목 앞): 급발진 🚙💨💨 · 돌진·역주행 💥🚘 · 화재 🔥
export function issueEmoji(p) {
  const g = p.kwGroups || [];
  const t = `${p.title || ""} ${(p.kw || []).join(" ")}`;
  if (g.includes("acc_sudden") || /급발진/.test(t)) return "🚙💨💨";
  if (g.includes("acc_crash") || /돌진|역주행/.test(t)) return "💥🚘";
  if (g.includes("accident") || ((g.includes("yt_accident") || g.includes("quality")) && /화재|불이|불길|불타|불났|전소/.test(t))) return "🔥";
  return "";
}

// 카드 맨 위 작은 채널 아이콘 (사이트에서 쓰는 아이콘과 같게: 보배·클리앙·뽐뿌는 사이트 파비콘)
const FAVICON = (d) => `https://www.google.com/s2/favicons?domain=${d}&sz=128`;
export function channelIcon(ch, site = SITE_URL) {
  // 뽐뿌는 구글 아이콘 서비스 그림을 카카오가 못 불러와 우리 사이트에 같은 모양 그림을 둠
  const own = { youtube: "ch-youtube", cafe: "ch-cafe", news: "ch-news", blog: "ch-blog", instagram: "ch-instagram", ppomppu: "ch-ppomppu" };
  if (own[ch]) return `${site}/img/${own[ch]}.png`;
  return FAVICON({ bobae: "bobaedream.co.kr", clien: "clien.net", ppomppu: "ppomppu.co.kr" }[ch] || "hd-issue-monitor.web.app");
}

// 페달 오인 조작: '가속페달을 브레이크로 착각' · '페달 오조작' · 요약이 잘려 '가속페달을 브레이크로…'에서 끝난 경우 · 제목의 "가속페달 밟아"(운전자 진술)
const PEDAL_MISOP = /(가속\s*페달|엑셀|액셀|악셀|브레이크|페달)[^.。\n]{0,15}(착각|오인|혼동|헷갈|잘못\s*밟)|페달\s*(오조작|오인|조작\s*실수|실수)|(착각|혼동)[^.。\n]{0,6}(가속\s*페달|엑셀|액셀|브레이크)|(가속\s*페달|엑셀|액셀|악셀)[을를]\s*브레이크로|브레이크[를을]?\s*(가속\s*페달|엑셀|액셀)로|["“'‘]\s*(가속\s*페달|엑셀|액셀)\s*밟/;
const crashText = (p) => `${p.title || ""} ${p.desc || ""} ${(p.kw || []).join(" ")}`;
// 같은 사고 기사 묶기: 제목에서 흔한 말을 뺀 두 글자 이상 낱말이 2개 이상 겹치면 같은 사고로 봄 (예: 광명 · 대기실)
const CRASH_COMMON = new Set(["돌진", "사고", "차량", "경상", "부상", "중상", "사망", "운전자", "몰던", "운전", "들이받", "발생", "경찰", "70대", "60대", "80대", "50대", "4명", "3명", "2명", "1명", "5명", "급발진", "주장", "식당", "음식점", "SUV", "승용차", "택시", "트럭"]);
const crashWords = (t) => new Set((String(t).match(/[가-힣A-Za-z0-9]{2,}/g) || []).map((w) => w.replace(/(에서|으로|로|에|서|의|가|이|을|를|은|는)$/, "")).filter((w) => w.length >= 2 && !CRASH_COMMON.has(w)));
// '대기실'과 '외부대기실'처럼 한쪽이 다른 쪽을 품어도 같은 낱말로 셈
const sameCrash = (a, b) => { let n = 0; for (const w of a) if ([...b].some((x) => x.includes(w) || w.includes(x)) && ++n >= 2) return true; return false; };
export const _crashTest = (t1, t2) => sameCrash(crashWords(t1), crashWords(t2));
// 날짜 아래 덧붙이는 줄: [ 차종 : 쏘나타 ] / [ 차종 : 미상 ] · 돌진·급발진 글은 [ 급발진 주장 ] / [ 급발진 주장 여부 미상 ]
export function infoLines(p) {
  const ms = modelsIn(p);
  const out = [`[ 차종 : ${ms.length ? ms.join(", ") : "미상"} ]`];
  const em = issueEmoji(p);
  if (em === "🚙💨💨" || em === "💥🚘") {
    const t = crashText(p);
    // 이 글 요약에 없어도 같은 사고 다른 기사에 나오면 반영 (p._claim · p._pedal: 알림 보낼 때 채움)
    const claim = /급발진/.test(t) || !!p._claim;
    const misop = PEDAL_MISOP.test(t) || !!p._pedal;
    out.push(misop ? `[ ${claim ? "급발진 주장 · " : ""}페달 오인 조작 ]` : claim ? "[ 급발진 주장 ]" : "[ 급발진 주장 여부 미상 ]");
  }
  return out;
}

// 카톡 카드: [아이콘 채널 · 매체] / (유튜브 썸네일) / 제목 / [ 날짜 : … ] / 게시물 보기
export function alertCard(p, link, site = SITE_URL, note = "") {
  const ch = CHANNELS[p.channel] || { name: p.channel };
  const vid = p.channel === "youtube" ? (String(p.url || "").match(/[?&]v=([\w-]{6,})/) || String(p.url || "").match(/shorts\/([\w-]{6,})/) || [])[1] : null;
  // 맨 위 그림: 유튜브 = 영상 썸네일 · 사고 글 = 사고 종류 색 띠(화재·돌진·급발진) · 그 밖 = 채널 색 띠
  const kind = { "🔥": "fire", "💥🚘": "crash", "🚙💨💨": "sudden" }[issueEmoji(p)];
  const BANDS = new Set(["news", "cafe", "blog", "instagram", "bobae", "clien", "ppomppu"]);
  const img = p.channel === "youtube" ? (vid ? `https://i.ytimg.com/vi/${vid}/mqdefault.jpg` : p.thumb || `${site}/img/kakao/youtube.jpg`)
    : kind ? `${site}/img/kakao/${kind}.jpg` : BANDS.has(p.channel) ? `${site}/img/kakao/${p.channel}.jpg` : null;
  const imgSize = p.channel === "youtube" ? { image_width: 640, image_height: 360 } : { image_width: 800, image_height: 400 };
  const when = alertWhen(p);
  // 공유 표시는 첫 줄, 날짜·차종미상은 둘째 줄 (날짜가 중간에서 잘리지 않게)
  const line2 = when ? `[ 날짜 : ${when} ]` : "";
  // 카톡 카드 맨 위 이름 칸은 16자까지만 보임
  const src = String(p.source || "").trim();
  const full = `${ch.name}${src ? ` · ${src}` : ""}`;
  // 채널은 카드 그림(색 띠·아이콘)으로 구분되므로: '채널 · 이름'이 길면 이름만, 이름만으로도 길면 위엔 채널 · 날짜 위 줄에 [ 이름 ]
  const top = full.length <= 16 ? full : src && src.length <= 16 ? src : ch.name;
  const srcLine = src && !top.includes(src) ? `[ ${src} ]` : "";
  // 카톡 카드 설명은 제목 아래 2줄 정도만 보여서, 차종·급발진 주장은 한 줄로 합침 (셋째 줄이 '…'로 잘리던 문제)
  const info = infoLines(p).map((x) => x.replace(/^\[\s*|\s*\]$/g, "")).join(" · ");
  const desc = [note, srcLine, line2, info ? `[ ${info} ]` : ""].filter(Boolean).join("\n");
  const l = { web_url: link, mobile_web_url: link };
  return {
    object_type: "feed",
    content: { title: `${issueEmoji(p) ? `${issueEmoji(p)} ` : ""}${p.title || ""}`.slice(0, 120), description: desc.slice(0, 200), link: l, ...(img ? { image_url: img, ...imgSize } : {}) },
    item_content: { profile_text: top.slice(0, 16), profile_image_url: channelIcon(p.channel, site) },
    buttons: [{ title: "게시물 보기", link: l }],
  };
}

// 카톡 메시지: 채널 / 제목 / 링크를 한 줄씩 띄워서 (카카오 '나에게 보내기' 글자 수 200자 제한)
export function formatAlert(p) {
  const ch = CHANNELS[p.channel] || { name: p.channel, icon: "🔔" };
  const head = `${ch.icon} [${ch.name}]${p.source ? ` ${p.source}` : ""}`.slice(0, 50);
  const w = alertWhen(p);
  const when = [w ? `[ 날짜 : ${w} ]` : "", ...infoLines(p)].filter(Boolean).map((x) => `\n${x}`).join("");
  const tail = `${when}\n\n${p.url}`;
  const room = Math.max(20, 200 - head.length - tail.length - 2);
  const em = issueEmoji(p);
  const raw = `${em ? `${em} ` : ""}${p.title}`;
  const title = raw.length > room ? `${raw.slice(0, room - 1)}…` : raw;
  return `${head}\n\n${title}${tail}`.slice(0, 200);
}

export async function sendAlerts(created, ctx, secrets, log) {
  // 동호회·유튜브는 관심 목록(관심 동호회 51곳 · 관심 유튜브)에서 나온 글만 알림 (설정에서 끌 수 있음)
  const favOnly = { cafe: true, youtube: true, ...(ctx.settings.alert?.favOnly || {}) };
  const skipRules = parseRules(ctx.settings.alert?.excludeTitle ?? DEFAULT_SETTINGS.alert.excludeTitle);
  const maxAgeMs = (Number(ctx.settings.alert?.maxAgeHours) || 3) * 3600e3;
  const fresh = (p) => !p.time?.toMillis || Date.now() - p.time.toMillis() <= maxAgeMs;
  const cand = created.filter((p) => p.alert && (p.isIssue || p.must) && !p.manualGarbage && !p.dupOf && fresh(p) && !(favOnly[p.channel] && !p.fav) && (p.must || !matchRules(norm(p.title), skipRules).length)).sort((a, b) => a.time.toMillis() - b.time.toMillis());
  if (!cand.length) return;
  if (!secrets.kakaoRestKey) { log.push("알림: 카카오 키 없음"); return; }
  const cfg = ctx.settings.alert || {};
  const th = Number(cfg.dupThreshold) || 0.8;
  const now = Date.now();
  const st = await getState("alert_recent");
  const recent = (st.items || []).filter((x) => x.at > now - (Number(cfg.dupHours) || 24) * 3600e3);
  const picked = [];
  for (const p of cand) {
    if (findSimilar(p.title, recent, th)) continue;
    recent.push({ t: p.title, at: now, id: p.id });
    picked.push(p);
  }
  // 같은 사고 기사들의 단서(급발진 주장 · 페달 오인 조작)를 모음: 이번에 들어온 글 + 최근 24시간 동안 본 사고 기사
  const crashes = (st.crashes || []).filter((x) => x.at > now - 24 * 3600e3);
  for (const p of created) {
    const em = issueEmoji(p);
    if (em !== "🚙💨💨" && em !== "💥🚘") continue;
    const t = crashText(p), pd = PEDAL_MISOP.test(t), cl = /급발진/.test(t);
    crashes.push({ w: [...crashWords(p.title)].slice(0, 12), pd, cl, at: now });
  }
  for (const p of picked) {
    const em = issueEmoji(p);
    if (em !== "🚙💨💨" && em !== "💥🚘") continue;
    const mine = crashWords(p.title);
    for (const x of crashes) if (sameCrash(mine, new Set(x.w))) { if (x.pd) p._pedal = true; if (x.cl) p._claim = true; }
  }
  await setState("alert_recent", { items: recent.slice(-500), crashes: crashes.slice(-300) });
  if (!picked.length) return;

  const site = ctx.settings.siteUrl || SITE_URL;
  const users = await db.collection("users").where("status", "==", "active").where("alertOn", "==", true).get();
  let sent = 0;
  const perPost = new Map(); // 글 id → 받은 사람 이름
  let failed = 0;
  let notConnected = 0;
  let noChannel = 0;
  let cardFail = "";
  const pushBy = {}; // 웹 푸시(폰 잠금화면 알림): 사람별 보낼 글
  for (const u of users.docs) {
    const prof = u.data();
    const chs = prof.alertChannels && prof.alertChannels.length ? prof.alertChannels : Object.keys(CHANNELS);
    const mine = picked.filter((p) => chs.includes(p.channel) && (!prof.alertIssueOnly || p.isIssue));
    if (mine.length) pushBy[u.id] = mine.slice(0, 6).map((p) => { const ch = CHANNELS[p.channel] || { name: p.channel }; const em = issueEmoji(p); return { title: `${em ? `${em} ` : "🔔 "}새 이슈 알림 · ${ch.name}${p.source ? ` · ${String(p.source).slice(0, 20)}` : ""}`, body: String(p.title || "").slice(0, 120), url: goLink(site, p.url, p.id), tag: p.id, icon: "/img/app-kakao-192.png?v=4" }; });
    if (!prof.kakaoConnected) { notConnected++; continue; }
    if (!mine.length) noChannel++;
    const max = Number(cfg.maxPerRun) || 15;
    try {
      for (const p of mine.slice(0, max)) { const link = goLink(site, p.url, p.id); const r = await kakaoSendCard(u.id, alertCard(p, link, site), formatAlert(p), link, secrets); if (r?.fallback && !cardFail) cardFail = r.fallback; sent++; perPost.set(p.id, [...(perPost.get(p.id) || []), prof.name || prof.email || u.id]); }
      if (mine.length > max) {
        await kakaoSend(u.id, `🔔 새 이슈 게시물 ${mine.length - max}건이 더 있습니다.\n모니터링 시스템에서 확인해 주세요.`, `${site}/#/posts`, secrets, "시스템 열기");
        sent++;
      }
    } catch (e) {
      failed++;
      log.push(`알림 실패 (${prof.name || prof.email}): ${e.message}`);
    }
  }
  // 카톡으로 나간 글에 표시 (목록에서 '카톡 발송' 뱃지)
  if (perPost.size) {
    const batch = db.batch();
    for (const [id, names] of perPost) batch.update(db.doc(`posts/${id}`), { alerted: true, alertedAt: new Date(), alertedTo: names.slice(0, 20) });
    await batch.commit().catch((e) => log.push(`발송 표시 실패: ${e.message}`));
  }
  // 웹 푸시 (등록한 기기 · 폰이 잠겨 있어도)
  try {
    const r = await (await import("./webpush.js")).sendToUsers(pushBy);
    if (r.devices) log.push(`폰 알림(웹 푸시): 기기 ${r.devices}대에 ${r.sent}건${r.removed ? ` · 끊긴 기기 ${r.removed}대 정리` : ""}`);
  } catch (e) { log.push(`폰 알림 실패: ${e.message}`.slice(0, 120)); }
  // 화면 상단 '카톡 알림 띠'용: 최근 발송 30건 · 오늘 발송 건수 (나에게 보내기는 휴대폰 알림이 없어 화면에서 바로 보이게)
  if (perPost.size) {
    try {
      const ref = db.doc("status/kakao");
      const prev = (await ref.get()).data() || {};
      const now = new Date();
      const day = kstParts(now).day;
      const fresh = picked.filter((p) => perPost.has(p.id)).map((p) => ({ id: p.id, title: String(p.title || "").slice(0, 140), url: p.url, channel: p.channel, source: String(p.source || "").slice(0, 60), emoji: issueEmoji(p) || "", at: now }));
      await ref.set({ items: [...fresh, ...(prev.items || []).filter((x) => !perPost.has(x.id))].slice(0, 30), day, today: (prev.day === day ? prev.today || 0 : 0) + fresh.length, at: now });
    } catch (e) { log.push(`카톡 알림 띠 기록 실패: ${e.message}`.slice(0, 120)); }
  }
  await db.collection("alerts").add({ at: new Date(), posts: picked.map((p) => ({ id: p.id, title: p.title, channel: p.channel, url: p.url })), sent, failed });
  if (cardFail) log.push(`카톡 카드 실패 → 글자 메시지로 보냄: ${cardFail}`.slice(0, 160));
  log.push(`알림: ${picked.length}건 (메시지 ${sent}통${failed ? `, 실패 ${failed}명` : ""})${sent ? "" : ` — 알림 켠 사용자 ${users.size}명${notConnected ? `, 카톡 미연결 ${notConnected}명` : ""}${noChannel ? `, 받을 채널 아님 ${noChannel}명` : ""}`}`);
}
