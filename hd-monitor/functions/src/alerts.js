// 알림: 알림 그룹 키워드가 걸린 새 글 → 제목 유사도 80% 이상이면 대표 1건만 → 알림 켠 담당자 모두에게 카카오톡
import { db, getState, setState } from "./db.js";
import { CHANNELS, DEFAULT_SETTINGS } from "./defaults.js";
import { parseRules, matchRules, norm } from "./keywords.js";
import { kakaoSend } from "./kakao.js";
import { findSimilar } from "./similarity.js";

export const SITE_URL = "https://hd-issue-monitor.web.app";
const goLink = (site, url) => `${site}/go.html?u=${encodeURIComponent(url)}`;

// 카톡 메시지: 채널 / 제목 / 링크를 한 줄씩 띄워서 (카카오 '나에게 보내기' 글자 수 200자 제한)
export function formatAlert(p) {
  const ch = CHANNELS[p.channel] || { name: p.channel, icon: "🔔" };
  const head = `${ch.icon} [${ch.name}]${p.source ? ` ${p.source}` : ""}`.slice(0, 50);
  // 작성 일시 (한국 시각) — 작성 시각을 모르면 수집 시각
  const toD = (v) => (v?.toDate ? v.toDate() : v instanceof Date ? v : v ? new Date(v) : null);
  const d = toD(p.postedAt) || toD(p.time) || toD(p.collectedAt);
  const k = d && !isNaN(d) ? new Date(d.getTime() + 9 * 3600e3).toISOString() : "";
  const when = k ? `\n[ 날짜 : ${k.slice(0, 10).replace(/-/g, "/")} ${k.slice(11, 16)} ]` : "";
  const tail = `${when}\n\n${p.url}`;
  const room = Math.max(20, 200 - head.length - tail.length - 2);
  const title = p.title.length > room ? `${p.title.slice(0, room - 1)}…` : p.title;
  return `${head}\n\n${title}${tail}`.slice(0, 200);
}

export async function sendAlerts(created, ctx, secrets, log) {
  // 동호회·유튜브는 관심 목록(관심 동호회 51곳 · 관심 유튜브)에서 나온 글만 알림 (설정에서 끌 수 있음)
  const favOnly = { cafe: true, youtube: true, ...(ctx.settings.alert?.favOnly || {}) };
  const skipRules = parseRules(ctx.settings.alert?.excludeTitle ?? DEFAULT_SETTINGS.alert.excludeTitle);
  const maxAgeMs = (Number(ctx.settings.alert?.maxAgeHours) || 3) * 3600e3;
  const fresh = (p) => !p.time?.toMillis || Date.now() - p.time.toMillis() <= maxAgeMs;
  const cand = created.filter((p) => p.alert && (p.isIssue || p.must) && !p.manualGarbage && !p.dupOf && fresh(p) && !(favOnly[p.channel] && !p.fav) && !matchRules(norm(p.title), skipRules).length).sort((a, b) => a.time.toMillis() - b.time.toMillis());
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
  await setState("alert_recent", { items: recent.slice(-500) });
  if (!picked.length) return;

  const site = ctx.settings.siteUrl || SITE_URL;
  const users = await db.collection("users").where("status", "==", "active").where("alertOn", "==", true).get();
  let sent = 0;
  const perPost = new Map(); // 글 id → 받은 사람 이름
  let failed = 0;
  let notConnected = 0;
  let noChannel = 0;
  for (const u of users.docs) {
    const prof = u.data();
    if (!prof.kakaoConnected) { notConnected++; continue; }
    const chs = prof.alertChannels && prof.alertChannels.length ? prof.alertChannels : Object.keys(CHANNELS);
    const mine = picked.filter((p) => chs.includes(p.channel) && (!prof.alertIssueOnly || p.isIssue));
    if (!mine.length) noChannel++;
    const max = Number(cfg.maxPerRun) || 15;
    try {
      for (const p of mine.slice(0, max)) { await kakaoSend(u.id, formatAlert(p), goLink(site, p.url), secrets); sent++; perPost.set(p.id, [...(perPost.get(p.id) || []), prof.name || prof.email || u.id]); }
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
  await db.collection("alerts").add({ at: new Date(), posts: picked.map((p) => ({ id: p.id, title: p.title, channel: p.channel, url: p.url })), sent, failed });
  log.push(`알림: ${picked.length}건 (메시지 ${sent}통${failed ? `, 실패 ${failed}명` : ""})${sent ? "" : ` — 알림 켠 사용자 ${users.size}명${notConnected ? `, 카톡 미연결 ${notConnected}명` : ""}${noChannel ? `, 받을 채널 아님 ${noChannel}명` : ""}`}`);
}
