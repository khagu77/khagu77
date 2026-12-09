// 유튜브
// - 관심 채널: 채널 RSS(무료·무제한·차단 없음)로 새 영상을 10분마다 확인. 인싸케이처럼 must 채널은 키워드와 관계없이 저장
// - 유튜브 전체: YouTube Data API 검색(검색 1회 = 100단위, 키 1개당 하루 10,000단위) — 하루 예산을 5분 단위로 나눠 씀
import * as cheerio from "cheerio";
import { decodeHtml, fetchWithTimeout, kstParts, pool } from "../util.js";
import { getState, setState } from "../db.js";

const TICKS_PER_DAY = 288;

export function parseRss(xml, fallbackChannelId) {
  const $ = cheerio.load(xml, { xmlMode: true });
  const channelName = $("feed > author > name").first().text() || $("feed > title").first().text();
  const out = [];
  $("entry").each((_, e) => {
    const el = $(e);
    const vid = el.find("yt\\:videoId").text();
    if (!vid) return;
    const d = new Date(el.find("published").text());
    out.push({
      channel: "youtube",
      title: decodeHtml(el.find("title").first().text()),
      desc: decodeHtml(el.find("media\\:description").text()).slice(0, 5000), // 분류는 설명 전체로 (저장은 400자)
      url: `https://www.youtube.com/watch?v=${vid}`,
      source: channelName,
      sourceId: el.find("yt\\:channelId").text() || fallbackChannelId,
      postedAt: isNaN(d) ? null : d,
      thumb: `https://i.ytimg.com/vi/${vid}/mqdefault.jpg`,
      vid,
      // RSS 는 쇼츠(릴스) 영상의 링크를 /shorts/ 주소로 줌
      short: /\/shorts\//.test(el.find("link").attr("href") || ""),
      views: el.find("media\\:statistics").attr("views") ?? null,
      likes: el.find("media\\:starRating").attr("count") ?? null,
    });
  });
  return out;
}

// RSS 가 막힐 때: 유튜브 API 로 채널의 최근 업로드 (채널당 1시간에 한 번 · 1단위)
async function channelUploadsApi(c, key) {
  const pl = `UU${String(c.id).slice(2)}`;
  const r = await fetchWithTimeout(`https://www.googleapis.com/youtube/v3/playlistItems?${new URLSearchParams({ part: "snippet,contentDetails", playlistId: pl, maxResults: "8", key })}`);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`${c.name} API ${r.status} ${j.error?.message || ""}`.slice(0, 120));
  return (j.items || []).map((it) => {
    const sn = it.snippet || {};
    const vid = it.contentDetails?.videoId || sn.resourceId?.videoId;
    const d = new Date(it.contentDetails?.videoPublishedAt || sn.publishedAt);
    return vid && {
      channel: "youtube", title: decodeHtml(sn.title || ""), desc: decodeHtml(sn.description || "").slice(0, 5000), url: `https://www.youtube.com/watch?v=${vid}`,
      source: c.name || sn.channelTitle, sourceId: c.id, postedAt: isNaN(d) ? null : d, thumb: `https://i.ytimg.com/vi/${vid}/mqdefault.jpg`, vid,
    };
  }).filter(Boolean);
}

// 중고차·렌트·리스·트럭/화물차·정비·세차 같은 판매·업체 채널 (채널 이름으로 판단)
const TRADE = /중고|중차|렌트|렌터카|(?<!크)리스(?!트)|장기|트럭|화물|덤프|경매|매매|딜러|카센터|카프라자|모터스|세차|검수|크리닝|엔진고장|dpf|차파는|차팔|싸게|견적|출고/i;
// 자동 추적 채널: 최근 30일 유튜브 검색으로 이슈 영상이 2번 이상 잡힌 채널(관심 채널 제외)을 RSS 로도 봄
// (검색은 하루 할당량이 작아 놓치는 영상이 있음 → 이슈 영상을 자주 올리는 채널은 RSS(무료)로 새 영상을 바로 확인)
async function autoChannels(settings) {
  const st = await getState("yt_auto");
  const max = Math.max(0, Number(settings.collect.youtubeAutoMax) || 150);
  if (st.at && st.max === max && st.v === 2 && Date.now() - st.at < 6 * 3600e3) return st.list || [];
  const favIds = new Set((settings.favYoutube || []).map((c) => c.id));
  const since = new Date(Date.now() - 30 * 86400e3);
  const { db } = await import("../db.js");
  const qs = await db.collection("posts").where("cats", "array-contains", "youtube").where("collectedAt", ">=", since).orderBy("collectedAt", "desc").select("sourceId", "source", "fav").get();
  const m = new Map();
  for (const d of qs.docs) {
    const p = d.data();
    if (p.fav || !/^UC[\w-]{20,}$/.test(p.sourceId || "") || favIds.has(p.sourceId)) continue;
    const e = m.get(p.sourceId) || { id: p.sourceId, name: p.source || "", n: 0, trade: TRADE.test(p.source || "") };
    e.n++; m.set(p.sourceId, e);
  }
  const list = [...m.values()].filter((e) => e.n >= 2).sort((a, b) => b.n - a.n).slice(0, max);
  await setState("yt_auto", { at: Date.now(), max, v: 2, list });
  return list;
}

export async function collectYoutubeRss({ settings, secrets = {}, log }) {
  const fav = (settings.favYoutube || []).map((c) => ({ ...c, auto: false }));
  let auto = [];
  if (settings.collect.youtubeAuto !== false) { try { auto = (await autoChannels(settings)).map((c) => ({ ...c, auto: true })); } catch (e) { log.push(`유튜브 자동 추적 채널: ${e.message}`.slice(0, 120)); } }
  // 수집 전용 채널(관심 아님): RSS로 새 영상을 빠짐없이 확인 · 실패해도 조용히 (자동 추적과 같게)
  const favIds = new Set(fav.map((c) => c.id));
  const watch = (settings.watchYoutube || []).filter((c) => /^UC[\w-]{20,}$/.test(c.id || "") && !favIds.has(c.id)).map((c) => ({ ...c, auto: true, watch: true }));
  const watchIds = new Set(watch.map((c) => c.id));
  auto = auto.filter((c) => !watchIds.has(c.id));
  const chans = [...fav, ...watch, ...auto];
  if (!chans.length) return [];
  const seenDoc = await getState("yt_rss_seen");
  const apiAt = seenDoc._apiAt || {};
  const key = String(secrets.youtubeKeys || "").split(/\s+/).filter(Boolean)[0];
  const out = [];
  let fail = 0;
  let read = 0;
  let viaApi = 0;
  let covered = 0;
  const { hour, minute } = kstParts();
  const hm = hour * 60 + (minute || 0);
  const peak = hm >= 7 * 60 + 30 && hm < 10 * 60; // 아침 집중 시간
  let peakApi = 0, peakApiNew = 0;
  const res = await pool(chans, 4, async (c) => {
    let items = [];
    let via = "yt:rss";
    try {
      const u = `https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(c.id)}`;
      let r = await fetchWithTimeout(u).catch(() => null);
      // 유튜브 RSS 는 가끔 503(일시 오류)을 줌 → 잠깐 쉬고 한 번 더
      if (!r || r.status >= 500) { await new Promise((ok) => setTimeout(ok, 1500)); r = await fetchWithTimeout(u); }
      if (!r.ok) throw new Error(`${c.name} RSS ${r.status}`);
      items = parseRss(await r.text(), c.id);
      if (!items.length) throw new Error(`${c.name} RSS 비어 있음`);
    } catch (e) {
      // RSS 실패 → API 로 대신 (관심 채널당 30분에 한 번 · 1단위)
      if (c.auto) return; // 자동 추적 채널은 RSS 실패해도 조용히 넘어감 (할당량·경고 아낌)
      if (key && Date.now() - (apiAt[c.id] || 0) < 30 * 60e3) { covered++; return; } // 30분 안에 API 로 확인한 채널 → 놓친 영상 없음 (실패로 세지 않음)
      if (!key) throw e;
      apiAt[c.id] = Date.now();
      items = await channelUploadsApi(c, key);
      via = "yt:api";
      viaApi++;
    }
    // 아침 7:30~10:00(관심 채널이 주로 올리는 때): RSS 가 늦게 반영되므로 API 로도 채널 최신 영상을 직접 확인 (채널당 10분에 한 번 · 할당량 1단위)
    if (peak && key && !c.auto && via === "yt:rss" && Date.now() - (apiAt[c.id] || 0) >= 10 * 60e3) {
      try {
        apiAt[c.id] = Date.now();
        const extra = await channelUploadsApi(c, key);
        const have = new Set(items.map((x) => x.vid));
        const add = extra.filter((x) => !have.has(x.vid));
        if (add.length) { items = [...items, ...add.map((x) => ({ ...x, _api: true }))]; peakApiNew += add.length; }
        peakApi++;
      } catch {}
    }
    read += items.length;
    const seen = new Set(seenDoc[c.id] || []);
    const oldMs = Date.now() - (Number(settings.collect.youtubeRssMaxDays) || 3) * 86400e3;
    for (const it of items) if (!seen.has(it.vid) && !(it.postedAt && it.postedAt.getTime() < oldMs)) { const { _api, ...rest } = it; out.push({ ...rest, source: c.name || it.source, requireMatch: true, ...(c.trade ? { strict: true } : {}), via: _api ? "yt:api" : c.watch ? "yt:watch" : c.auto ? "yt:auto" : via }); }
    seenDoc[c.id] = [...new Set([...items.map((x) => x.vid), ...seen])].slice(0, 40);
  });
  seenDoc._apiAt = apiAt;
  await markShorts(out.filter((x) => x.via === "yt:api"));
  for (const r of res) if (!r.ok) { fail++; if (fail <= 2) log.push(`유튜브 RSS: ${r.error.message}`); }
  await setState("yt_rss_seen", seenDoc);
  log.push(`유튜브 관심 채널 ${fav.length}곳${watch.length ? `·수집 전용 ${watch.length}곳` : ""}${auto.length ? `·자동 추적 ${auto.length}곳(판매·화물 채널 ${auto.filter((c) => c.trade).length}곳은 심각한 이슈만)` : ""} 확인 (영상 ${read}개 읽음${viaApi ? `, RSS 대신 API ${viaApi}곳` : ""}${covered ? `, RSS 일시 지연 ${covered}곳은 30분 안에 API로 확인함` : ""}${peakApi ? `, 아침 집중 확인 API ${peakApi}곳${peakApiNew ? `·RSS보다 먼저 ${peakApiNew}건` : ""}` : ""}), 새 영상 ${out.length}건${fail ? `, 실패 ${fail}` : ""}`);
  return out;
}

export async function collectYoutubeSearch({ queries, settings, secrets, log }) {
  const keys = String(secrets.youtubeKeys || "").split(/\s+/).map((s) => s.trim()).filter(Boolean);
  if (!keys.length || !queries.length) return [];
  const { day } = kstParts();
  const st = await getState("yt_search");
  if (st.day !== day) { st.day = day; st.used = {}; st.dead = {}; }
  // 할당량은 키가 아니라 Google Cloud 프로젝트 단위 · 검색은 'Search Queries per day'(하루 100번)로 따로 셈
  const unitsPerKey = Math.max(100, Number(settings.collect.youtubeDailyUnits) || 8000);
  const perDay = Math.floor(unitsPerKey / 100);
  st.credit = (st.credit || 0) + perDay / TICKS_PER_DAY;
  const n = Math.min(Math.floor(st.credit), 5);
  if (n < 1) { await setState("yt_search", st); return []; }
  st.credit -= n;
  const after = new Date(Date.now() - 3 * 86400e3).toISOString();
  const out = [];
  // 검색어를 10개씩 묶어 한 번에 검색 (유튜브 검색은 'A|B|C' = 하나라도) — 하루 할당량은 그대로, 검색어마다 도는 주기는 약 10배 짧아짐
  const uniq = [...new Set(queries.map((x) => String(x).trim()).filter(Boolean))];
  const groups = [];
  for (let g = 0; g < uniq.length; g += 10) groups.push(uniq.slice(g, g + 10).map((x) => (/\s/.test(x) ? `"${x}"` : x)).join("|"));
  let i = (st.gi || 0) % groups.length;
  for (let k = 0; k < n; k++) {
    const q = groups[i];
    i = (i + 1) % groups.length;
    const ki = keys.findIndex((_, x) => !st.dead[x] && (st.used[x] || 0) + 100 <= unitsPerKey);
    if (ki < 0) break;
    st.used[ki] = (st.used[ki] || 0) + 100;
    const u = `https://www.googleapis.com/youtube/v3/search?${new URLSearchParams({
      part: "snippet", type: "video", order: "date", q, maxResults: "50", regionCode: "KR", relevanceLanguage: "ko", publishedAfter: after, key: keys[ki],
    })}`;
    try {
      const r = await fetchWithTimeout(u);
      const j = await r.json();
      if (!r.ok) {
        if (r.status === 403) st.dead[ki] = true;
        throw new Error(j.error?.message || r.status);
      }
      for (const it of j.items || []) {
        const vid = it.id?.videoId;
        if (!vid) continue;
        const sn = it.snippet || {};
        out.push({
          channel: "youtube", title: decodeHtml(sn.title), desc: decodeHtml(sn.description), url: `https://www.youtube.com/watch?v=${vid}`,
          source: decodeHtml(sn.channelTitle), sourceId: sn.channelId, postedAt: sn.publishedAt ? new Date(sn.publishedAt) : null,
          thumb: `https://i.ytimg.com/vi/${vid}/mqdefault.jpg`, vid, via: "yt:search", query: q.slice(0, 80),
        });
      }
    } catch (e) {
      log.push(`유튜브 검색 "${q.slice(0, 40)}…": ${e.message}`);
    }
  }
  st.gi = i;
  await markShorts(out);
  await setState("yt_search", st);
  log.push(`유튜브 검색 ${n}회 (검색어 ${uniq.length}개를 ${groups.length}묶음으로 차례대로), 받은 영상 ${out.length}건`);
  return out;
}

// 쇼츠(릴스) 여부: youtube.com/shorts/ID 가 그대로 열리면(200) 쇼츠, 일반 영상이면 보통 영상 주소로 넘김(303)
export async function isShort(vid) {
  try {
    const r = await fetchWithTimeout(`https://www.youtube.com/shorts/${encodeURIComponent(vid)}`, { method: "HEAD", redirect: "manual" }, 8000);
    if (r.status === 200) return true;
    if (r.status >= 300 && r.status < 400) return false;
  } catch {}
  return null; // 모름
}

export const hasShortsTag = (t) => /#shorts?(?![a-z0-9])/i.test(String(t || ""));
export async function markShorts(items) {
  // 제목·설명에 #shorts 가 있으면 숏츠 (숏츠 주소 확인이 실패해도 놓치지 않게)
  for (const it of items) if (it.channel === "youtube" && it.short !== true && hasShortsTag(`${it.title} ${it.desc}`)) it.short = true;
  const todo = items.filter((it) => it.channel === "youtube" && it.short === undefined && it.vid).slice(0, 60);
  await pool(todo, 5, async (it) => { const v = await isShort(it.vid); if (v !== null) it.short = v; });
}

// 영상 통계 (조회수 · 좋아요 · 댓글수): videos.list 한 번에 50개 = 할당량 1단위
export async function videoStats(vids, secrets) {
  const keys = String(secrets.youtubeKeys || "").split(/\s+/).map((s) => s.trim()).filter(Boolean);
  const out = new Map();
  if (!keys.length) return out;
  const ids = [...new Set(vids.filter(Boolean))];
  for (let i = 0; i < ids.length; i += 50) {
    const chunk = ids.slice(i, i + 50);
    for (const key of keys) {
      try {
        const r = await fetchWithTimeout(`https://www.googleapis.com/youtube/v3/videos?${new URLSearchParams({ part: "statistics,snippet", id: chunk.join(","), key })}`);
        const j = await r.json().catch(() => ({}));
        if (!r.ok) { videoStats.lastError = `${r.status} ${j.error?.message || ""}`.slice(0, 120); continue; }
        for (const it of j.items || []) {
          const s = it.statistics || {};
          out.set(it.id, { views: s.viewCount ?? null, likes: s.likeCount ?? null, comments: s.commentCount ?? null, desc: String(it.snippet?.description || "") });
        }
        break;
      } catch (e) { videoStats.lastError = e.message; }
    }
  }
  return out;
}

// 새로 수집한 영상에 통계 붙이기
export async function addVideoStats(items, secrets) {
  const yt = items.filter((it) => it && it.channel === "youtube" && it.vid);
  if (!yt.length) return 0;
  const m = await videoStats(yt.map((it) => it.vid), secrets);
  for (const it of yt) {
    const s = m.get(it.vid);
    if (!s) continue;
    const { desc, ...nums } = s;
    Object.assign(it, nums);
    if (desc && desc.length > String(it.desc || "").length) it.desc = decodeHtml(desc).slice(0, 5000); // 검색 결과의 짧은 설명 대신 전체 설명으로 분류 (저장은 400자)
  }
  return m.size;
}
