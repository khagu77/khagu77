// 인스타그램: Meta 공식 Instagram API(페이스북 로그인 방식) 해시태그 검색 — 개발 모드(심사 없이) · 연결한 비즈니스 계정으로
// 한도: 계정당 7일에 서로 다른 해시태그 30개 · 시간당 호출 200회 → 5분마다 해시태그 몇 개씩 돌아가며 최근 게시물 확인
import { getState, setState, SECRETS_REF } from "../db.js";
import { fetchWithTimeout } from "../util.js";
import { HMG_ANY } from "../classify.js";
import { leakText } from "../leak.js";

const G = "https://graph.facebook.com";

async function graph(path, params) {
  const r = await fetchWithTimeout(`${G}/${path}?${new URLSearchParams(params)}`);
  const j = await r.json().catch(() => ({}));
  if (!r.ok || j.error) {
    const e = new Error(j.error?.message || `HTTP ${r.status}`);
    e.code = j.error?.code;
    throw e;
  }
  return j;
}

export const parseHashtags = (text) => [...new Set(String(text || "").split(/[\s,+#\n]+/).map((t) => t.trim().toLowerCase()).filter(Boolean))].slice(0, 30);

// 연결: 페이스북 로그인 코드 → 60일 토큰 → 연결된 인스타그램 비즈니스 계정 찾기
export async function igConnect(code, redirectUri, secrets) {
  if (!secrets.metaAppId || !secrets.metaAppSecret) throw new Error("설정 → API 키에 Meta 앱 ID·앱 시크릿 코드를 먼저 넣어 주세요");
  const short = await graph("oauth/access_token", { client_id: secrets.metaAppId, client_secret: secrets.metaAppSecret, redirect_uri: redirectUri, code });
  const long = await graph("oauth/access_token", { grant_type: "fb_exchange_token", client_id: secrets.metaAppId, client_secret: secrets.metaAppSecret, fb_exchange_token: short.access_token });
  const pages = await graph("me/accounts", { fields: "name,instagram_business_account{id,username}", access_token: long.access_token, limit: "100" });
  const page = (pages.data || []).find((p) => p.instagram_business_account);
  if (!page) throw new Error("연결된 인스타그램 비즈니스 계정을 찾지 못했습니다. 인스타그램 계정을 비즈니스로 바꾸고 페이스북 페이지에 연결했는지, 로그인할 때 그 페이지를 선택했는지 확인해 주세요");
  const ig = page.instagram_business_account;
  const data = { igToken: long.access_token, igTokenExp: Date.now() + (long.expires_in || 60 * 86400) * 1000, igUserId: ig.id, igUsername: ig.username || "", igPage: page.name || "" };
  await SECRETS_REF().set(data, { merge: true });
  return { username: data.igUsername, page: data.igPage, expiresAt: data.igTokenExp };
}

// 60일 토큰을 만료 10일 전에 자동 연장
async function refreshIfNeeded(secrets, log) {
  if (!secrets.igToken || !(secrets.igTokenExp - Date.now() < 10 * 86400e3)) return secrets.igToken;
  try {
    const long = await graph("oauth/access_token", { grant_type: "fb_exchange_token", client_id: secrets.metaAppId, client_secret: secrets.metaAppSecret, fb_exchange_token: secrets.igToken });
    await SECRETS_REF().set({ igToken: long.access_token, igTokenExp: Date.now() + (long.expires_in || 60 * 86400) * 1000 }, { merge: true });
    log.push("인스타그램: 로그인 토큰 연장");
    return long.access_token;
  } catch (e) {
    log.push(`인스타그램: 토큰 연장 실패 — 설정에서 다시 연결해 주세요 (${e.message})`);
    return secrets.igToken;
  }
}

export async function collectInstagram({ settings, secrets, log }) {
  const ig = settings.instagram || {};
  if (!ig.on || !secrets.igToken || !secrets.igUserId) return [];
  const tags = parseHashtags(ig.hashtags);
  const st = await getState("instagram");
  if (!tags.length && !parseAccounts(ig.watchAccounts).length && !Object.keys(st.auto || {}).length) return [];
  const token = await refreshIfNeeded(secrets, log);
  const own = String(secrets.igUsername || "").toLowerCase();
  const note = (cap, w) => harvest(st, cap, w, own);
  st.ids ||= {};
  st.seen ||= {};
  if (st.pauseUntil > Date.now()) { log.push(`인스타그램: 한도 때문에 잠시 쉬는 중 (${Math.ceil((st.pauseUntil - Date.now()) / 60000)}분)`); return []; }
  const perTick = Math.max(1, Math.min(10, Number(ig.perTick) || 4));
  let i = tags.length ? (st.i || 0) % tags.length : 0;
  const out = [];
  let done = 0;
  for (let n = 0; n < Math.min(perTick, tags.length); n++) {
    const tag = tags[i];
    i = (i + 1) % tags.length;
    try {
      if (!st.ids[tag]) {
        const r = await graph("ig_hashtag_search", { user_id: secrets.igUserId, q: tag, access_token: token });
        st.ids[tag] = r.data?.[0]?.id || "none";
      }
      if (st.ids[tag] === "none") continue;
      const r = await graph(`${st.ids[tag]}/recent_media`, { user_id: secrets.igUserId, fields: "id,caption,permalink,timestamp,media_type,like_count,comments_count", limit: "50", access_token: token });
      done++;
      const seen = new Set(st.seen[tag] || []);
      for (const m of r.data || []) {
        if (!m.permalink || seen.has(m.id)) continue;
        const cap = String(m.caption || "").replace(/\s+/g, " ").trim();
        if (HMG_ANY.test(cap)) note(cap, leakText(cap) ? 3 : CARISH.test(cap) ? 1 : 0);
        const d = new Date(m.timestamp);
        out.push({
          channel: "instagram", title: (cap.split(/(?<=[.!?…])\s|#/)[0] || cap).slice(0, 100) || `#${tag} 게시물`, desc: cap.slice(0, 400),
          url: m.permalink, source: `#${tag}`, sourceId: tag, postedAt: isNaN(d) ? null : d, via: "instagram", query: tag,
          comments: m.comments_count ?? null, likes: m.like_count ?? null,
        });
      }
      st.seen[tag] = (r.data || []).map((m) => m.id).slice(0, 100);
    } catch (e) {
      log.push(`인스타그램 #${tag}: ${e.message}`.slice(0, 160));
      if (e.code === 4 || e.code === 17 || e.code === 32 || /limit/i.test(e.message)) { st.pauseUntil = Date.now() + 60 * 60e3; break; }
      if (e.code === 190) { log.push("인스타그램: 로그인이 만료됐습니다. 설정 → API 키에서 다시 연결해 주세요"); break; }
    }
  }
  st.i = i;
  // 유출 감시 계정: 신차 스파이샷·광고 촬영 유출을 자주 올리는 계정(해외 포함)의 최근 게시물을 5분마다 직접 확인
  //  (비즈니스·크리에이터 계정만 볼 수 있음 · 해시태그 한도와 별개 · 시간당 200회 안에서 5분마다 최대 8곳)
  const manual = parseAccounts(ig.watchAccounts);
  const autoFound = await autoDiscover(st, token, secrets, log, manual);
  const accs = [...new Set([...manual, ...Object.keys(st.auto || {})])].slice(0, 40);
  let accDone = 0, accNew = 0;
  if (accs.length && !(st.pauseUntil > Date.now())) {
    st.seenA ||= {};
    let wi = (st.wi || 0) % accs.length;
    for (let n = 0; n < Math.min(8, accs.length); n++) {
      const u = accs[wi];
      wi = (wi + 1) % accs.length;
      try {
        const r = await graph(secrets.igUserId, { fields: `business_discovery.username(${u}){username,media.limit(12){id,caption,permalink,timestamp,media_type,like_count,comments_count}}`, access_token: token });
        accDone++;
        const first = !st.seenA[u];
        const seen = new Set(st.seenA[u] || []);
        const media = r.business_discovery?.media?.data || [];
        for (const m of media) {
          if (!m.permalink || seen.has(m.id)) continue;
          const d = new Date(m.timestamp);
          if (first && !(Date.now() - d < 6 * 3600e3)) continue; // 처음 추가한 계정은 옛 글로 알림이 쏟아지지 않게 최근 6시간 것만
          const cap = String(m.caption || "").replace(/\s+/g, " ").trim();
          const hmg = HMG_ANY.test(cap);
          if (CARISH.test(cap)) note(cap, hmg && leakText(cap) ? 3 : 1);
          if (st.auto?.[u] && hmg && d > (st.auto[u].hit || 0)) st.auto[u].hit = +d;
          // 직접 넣은 계정은 현대차 얘기면 바로 · 스스로 찾은 계정은 현대차 + 유출 표현일 때만 바로 (그 밖은 보통 글처럼 분류)
          const watch = manual.includes(u) || (hmg && leakText(cap));
          out.push({
            channel: "instagram", title: (cap.split(/(?<=[.!?…])\s|#/)[0] || cap).slice(0, 100) || `@${u} 게시물`, desc: cap.slice(0, 400),
            url: m.permalink, source: `@${u}`, sourceId: `@${u}`, postedAt: isNaN(d) ? null : d, via: "instagram", query: `@${u}`, ...(watch ? { leakWatch: true } : {}),
            comments: m.comments_count ?? null, likes: m.like_count ?? null,
          });
          accNew++;
        }
        st.seenA[u] = media.map((m) => m.id).slice(0, 40);
      } catch (e) {
        if (st.auto?.[u] && !manual.includes(u) && (e.code === 100 || e.code === 110)) { delete st.auto[u]; (st.bad ||= {})[u] = Date.now(); log.push(`인스타그램: 스스로 찾은 감시 계정 @${u} 을(를) 더 볼 수 없어 뺌`); continue; }
        log.push(`인스타그램 @${u}: ${e.message}`.slice(0, 160));
        if (e.code === 4 || e.code === 17 || e.code === 32 || /limit/i.test(e.message)) { st.pauseUntil = Date.now() + 60 * 60e3; break; }
        if (e.code === 190) break;
      }
    }
    st.wi = wi;
  }
  pruneAuto(st, log);
  await setState("instagram", st);
  const nAuto = Object.keys(st.auto || {}).length;
  log.push(`인스타그램: 해시태그 ${done}개 확인 (전체 ${tags.length}개 중)${accs.length ? `, 유출 감시 계정 ${accDone}곳 확인 (전체 ${accs.length}곳${nAuto ? ` · 스스로 찾은 ${nAuto}곳` : ""})` : ""}${autoFound.length ? `, 새로 찾은 감시 계정 ${autoFound.map((u) => `@${u}`).join(" ")}` : ""}, 새 게시물 ${out.length}건${accNew ? ` (감시 계정 ${accNew}건)` : ""}`);
  return out;
}

// 유출 감시 계정: @아이디 · 프로필 주소 · 띄어쓰기/줄바꿈 구분 모두 받음
export const parseAccounts = (text) => [...new Set(String(text || "").split(/[\s,]+/).map((t) => t.trim().replace(/^https?:\/\/(www\.)?instagram\.com\//i, "").replace(/[/?#].*$/, "").replace(/^@/, "").toLowerCase()).filter((t) => /^[a-z0-9._]{1,30}$/.test(t)))].slice(0, 40);

// ── 유출 감시 계정 스스로 찾기 ──
//  ① 현대차 글(해시태그·감시 계정)의 캡션에 나온 @출처를 모음 (유출 표현과 함께면 가중치 3, 자동차 얘기면 1)
//  ② 점수 3 이상 후보를 5분마다 1곳씩 실제로 열어 봄 → 최근 12개 중 자동차 글 4개 이상 + 현대차 글 1개 이상이면 감시 목록에 추가
//  ③ 120일 동안 현대차 글이 없으면 뺌 · 볼 수 없는 계정(개인 계정)·자동차 계정이 아니면 30일 동안 다시 안 봄
export const CARISH = /\bcars?\b|automotive|\bauto\b|vehicle|\bsuv\b|sedan|hatchback|pickup|\bev\b|spy|prototype|spotted|camo|facelift|render|motor|자동차|신차|차량|위장|테스트\s*카|스파이|hyundai|genesis|\bkia\b|기아|현대|제네시스|bmw|mercedes|toyota|tesla|porsche|audi|volkswagen|honda|سيارة|سيارات|هيونداي|كيا|جينيسيس|voiture|coche|macchina|fahrzeug|erlk[öo]nig|prototyp/i;
const OFFICIAL = /^(hyundai|genesis|kia|hmg)[a-z0-9._]*$/; // 공식 계정은 유출이 아니라서 제외
// 처음 살펴볼 후보 (확인을 거쳐 비즈니스·자동차 계정일 때만 실제로 추가됨)
const SEED = ["kindelauto", "thekoreancarblog", "carscoops", "motor1com", "autospies", "carspyshots", "walkoautomotive", "kcarblog"];
export const mentionsIn = (cap) => [...String(cap || "").matchAll(/(?:^|[^\w.@])@([a-z0-9._]{3,30})/gi)].map((m) => m[1].toLowerCase().replace(/\.+$/, "")).filter((u) => u.length >= 3);
export function harvest(st, cap, w, own = "") {
  if (!w) return;
  st.cand ||= {};
  for (const u of mentionsIn(cap)) {
    if (u === own || OFFICIAL.test(u) || st.auto?.[u] || (st.bad?.[u] > Date.now() - 30 * 86400e3)) continue;
    const c = (st.cand[u] ||= { n: 0 });
    c.n += w;
    c.at = Date.now();
  }
  const ks = Object.keys(st.cand);
  if (ks.length > 200) ks.sort((a, b) => (st.cand[a].at || 0) - (st.cand[b].at || 0)).slice(0, ks.length - 200).forEach((k) => delete st.cand[k]);
}
export function judgeAccount(media) {
  const caps = media.map((m) => String(m.caption || ""));
  return caps.filter((c) => CARISH.test(c)).length >= 4 && caps.some((c) => HMG_ANY.test(c));
}
async function autoDiscover(st, token, secrets, log, manual) {
  st.auto ||= {};
  st.bad ||= {};
  st.cand ||= {};
  if (!st.seeded) { for (const u of SEED) if (!st.auto[u]) st.cand[u] = { n: 3, at: Date.now() }; st.seeded = 1; }
  if (st.pauseUntil > Date.now() || Object.keys(st.auto).length + manual.length >= 40) return [];
  const u = Object.keys(st.cand).filter((k) => st.cand[k].n >= 3 && !manual.includes(k)).sort((a, b) => st.cand[b].n - st.cand[a].n)[0];
  if (!u) return [];
  delete st.cand[u];
  try {
    const r = await graph(secrets.igUserId, { fields: `business_discovery.username(${u}){username,media.limit(12){id,caption,timestamp}}`, access_token: token });
    const media = r.business_discovery?.media?.data || [];
    if (!judgeAccount(media)) { st.bad[u] = Date.now(); return []; }
    const hit = Math.max(0, ...media.filter((m) => HMG_ANY.test(String(m.caption || ""))).map((m) => +new Date(m.timestamp) || 0));
    st.auto[u] = { at: Date.now(), hit };
    (st.seenA ||= {})[u] = media.map((m) => m.id); // 지금까지 글로는 알림 안 보냄
    return [u];
  } catch (e) {
    if (e.code === 4 || e.code === 17 || e.code === 32 || /limit/i.test(e.message)) st.pauseUntil = Date.now() + 60 * 60e3;
    else st.bad[u] = Date.now();
    return [];
  }
}
function pruneAuto(st, log) {
  const now = Date.now();
  for (const [u, a] of Object.entries(st.auto || {})) {
    if (now - a.at > 30 * 86400e3 && now - (a.hit || 0) > 120 * 86400e3) { delete st.auto[u]; st.bad[u] = now; delete st.seenA?.[u]; log.push(`인스타그램: 120일 동안 현대차 글이 없어 감시 계정 @${u} 뺌`); }
  }
  for (const [u, t] of Object.entries(st.bad || {})) if (now - t > 30 * 86400e3) delete st.bad[u];
}
