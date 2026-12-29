// 자동차 커뮤니티 (보배드림 · 클리앙 · 뽐뿌) — 로그인 없는 공개 게시판 목록을 5분마다 1~2쪽 읽음
// 제목에 현대차 관련어나 이슈어가 있는 글만 저장 (LX3 수집기와 같은 게시판 규칙)
import * as cheerio from "cheerio";
import { decodeHtml, fetchHtml, pool, sleep } from "../util.js";
import { getState, setState } from "../db.js";

export function boardAdapter(url) {
  let u;
  try { u = new URL(url); } catch { return null; }
  const host = u.hostname.replace(/^m\./, "www.");
  if (host.endsWith("bobaedream.co.kr")) {
    const code = u.searchParams.get("code") || "national";
    return {
      channel: "bobae", site: "보배드림", key: `bobae:${code}`,
      listUrl: (p) => `https://www.bobaedream.co.kr/list?code=${encodeURIComponent(code)}&page=${p}`,
      articleId: (href) => {
        const m = String(href).replace(/&amp;/g, "&").match(/\/view\?[^"']*code=([^&"']+)[^"']*&No=(\d+)|\/view\?[^"']*No=(\d+)[^"']*code=([^&"']+)/i);
        if (!m) return null;
        const c = m[1] || m[4];
        const no = m[2] || m[3];
        return c === code ? no : null;
      },
      articleUrl: (id) => `https://www.bobaedream.co.kr/view?code=${encodeURIComponent(code)}&No=${id}`,
    };
  }
  if (host.endsWith("clien.net")) {
    const board = u.pathname.match(/\/service\/board\/([^/?#]+)/)?.[1] || "cm_car";
    return {
      channel: "clien", site: "클리앙", key: `clien:${board}`,
      listUrl: (p) => `https://www.clien.net/service/board/${board}?&od=T31&po=${p - 1}`,
      articleId: (href) => String(href).match(new RegExp(`/service/board/${board}/(\\d+)`))?.[1] || null,
      articleUrl: (id) => `https://www.clien.net/service/board/${board}/${id}`,
    };
  }
  if (host.endsWith("ppomppu.co.kr")) {
    const id = u.searchParams.get("id") || "car";
    return {
      channel: "ppomppu", site: "뽐뿌", key: `ppomppu:${id}`,
      listUrl: (p) => `https://www.ppomppu.co.kr/zboard/zboard.php?id=${encodeURIComponent(id)}&page=${p}`,
      articleId: (href) => {
        const q = String(href).replace(/&amp;/g, "&");
        if (!/view\.php/.test(q)) return null;
        return q.match(/[?&]id=([^&#]+)/)?.[1] === id ? q.match(/[?&]no=(\d+)/)?.[1] || null : null;
      },
      articleUrl: (no) => `https://www.ppomppu.co.kr/zboard/view.php?id=${encodeURIComponent(id)}&no=${no}`,
    };
  }
  return null;
}

// 목록 한 줄의 글자에서 작성 시각 찾기 (오늘 글은 시:분만, 지난 글은 날짜만 나오는 게시판이 많음)
export function rowDate(text, now = new Date()) {
  const t = String(text || "");
  const kNow = new Date(now.getTime() + 9 * 3600e3);
  const Y = kNow.getUTCFullYear();
  const mk = (y, mo, d, h = 0, mi = 0) => new Date(Date.UTC(y, mo - 1, d, h - 9, mi));
  let m = t.match(/(20\d{2})[-./](\d{1,2})[-./](\d{1,2})\s+(\d{1,2}):(\d{2})/);
  if (m) return mk(+m[1], +m[2], +m[3], +m[4], +m[5]);
  m = t.match(/(?<!\d)(\d{2})[./](\d{1,2})[./](\d{1,2})\s+(\d{1,2}):(\d{2})/);
  if (m) return mk(2000 + +m[1], +m[2], +m[3], +m[4], +m[5]);
  m = t.match(/(?<![\d.:/-])(\d{1,2}):(\d{2})(?::\d{2})?(?![\d:])/);
  if (m) {
    const d = mk(Y, kNow.getUTCMonth() + 1, kNow.getUTCDate(), +m[1], +m[2]);
    return d > now ? new Date(d.getTime() - 86400e3) : d;
  }
  m = t.match(/(20\d{2})[-./](\d{1,2})[-./](\d{1,2})/) || t.match(/(?<!\d)(\d{2})[./](\d{1,2})[./](\d{1,2})(?!\d)/);
  if (m) return mk(m[1].length === 2 ? 2000 + +m[1] : +m[1], +m[2], +m[3]);
  m = t.match(/(?<![\d./])(\d{1,2})\/(\d{1,2})(?![\d./])/);
  if (m && +m[1] <= 12) { const d = mk(Y, +m[1], +m[2]); return d > now ? mk(Y - 1, +m[1], +m[2]) : d; }
  return null;
}

export function parseBoardList(html, ad) {
  const $ = cheerio.load(html);
  const best = new Map();
  $("a[href]").each((_, a) => {
    const id = ad.articleId($(a).attr("href") || "");
    if (!id) return;
    const raw = decodeHtml($(a).attr("title") || $(a).text());
    const title = raw.replace(/\s*\[\d+\]\s*$/, "").trim();
    if (!title || /^\d+$/.test(title)) return;
    const prev = best.get(id);
    if (prev && prev.title.length >= title.length) return;
    const row = $(a).closest("tr, li, .list_item, .symph_row, .bbs_list_item");
    // 칸 사이를 띄어서 읽음 (붙여 읽으면 '(25)11/21204' 처럼 날짜를 못 찾음)
    const rowText = decodeHtml($.html(row.length ? row : $(a).parent().parent()).replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ");
    // 조회수: 클리앙 .list_hit .hit ('90.4 k'), 보배드림 td.count
    const hitTxt = row.find(".list_hit .hit, td.count, .hit, .count").first().text().trim();
    const hm = hitTxt.match(/^([\d,.]+)\s*([kK만])?$/);
    const views = hm ? Math.round(parseFloat(hm[1].replace(/,/g, "")) * (hm[2] === "만" ? 1e4 : hm[2] ? 1e3 : 1)) : null;
    // 댓글 수: 제목 끝 [12] 또는 제목 옆 댓글 표시 (게시판마다 달라 못 찾으면 비움)
    const dc = row.attr("data-comment-count"); // 클리앙: 글 줄에 댓글 수가 들어 있음
    const cm = (dc != null && /^\d+$/.test(dc) ? [null, dc] : null) || raw.match(/\[(\d{1,5})\]\s*$/) || $(a).text().match(/\[(\d{1,5})\]\s*$/) || $(a).parent().find(".rSymph05, .reply, .list_comment, .baseList-c, .comment_count, .totreply").first().text().match(/(\d{1,5})/);
    // 보배드림: 댓글이 없으면 표시가 없음 → 0
    const comments = cm ? +cm[1] : row.length && row.find(".totreply").length === 0 && ad.channel === "bobae" ? 0 : null;
    best.set(id, { id, title, date: rowDate(rowText), comments, views });
  });
  return [...best.values()];
}

// 제목에 차종·브랜드는 없지만 차 고장·정비 이야기로 보이는 글 (예: '차량 주행 소음 잡기 힘드네요' — GV70은 본문에만 있음)
//  → 본문을 한 번 읽어서 차종·이슈어를 본문까지 보고 거름 (게시판마다 한 번에 최대 4건)
export const TROUBLE_TITLE = /소음|잡소리|고장|결함|불량|누수|누유|떨림|진동|경고등|방전|시동|변속|미션|엔진|브레이크|제동|정비|수리|교체|블루\s*핸즈|하이\s*테크|서비스\s*센터|센터|부품|재고|결품|리콜|무상|보증|AS\b|에이에스|화재|급발진|사고|문제|증상|이상해|이상한|말썽|하자|녹|부식|도장|단차|에어컨|히터|배터리/i;
const BODY_MAX = 6;
// 자동차 전용 게시판 (클리앙 자동차당 · 보배드림 국산차): 제목에 고장 말이 없어도 새 글은 본문까지 읽음 ('이거 정상인가요?' 같은 글도 빠짐없이)
export const CAR_BOARD = new Set(["clien:cm_car", "bobae:national"]);
// 제목에 이미 차종·브랜드가 있으면 제목만으로 걸러지므로 본문은 고장 말이 있을 때만 읽음
const HAS_CAR = /현대|제네시스|genesis|hyundai|그랜저|쏘나타|아반떼|싼타페|팰리세이드|투싼|코나|캐스퍼|스타리아|포터|아이오닉|넥쏘|베뉴|G[789]0|GV[0-9]{2}|EQ900/i;
export function boardBody(html) {
  const $ = cheerio.load(html);
  const el = $(".post_article, .post_content, .bodyCont, .board-contents, #bodyCont, article").first();
  if (!el.length) return "";
  el.find("script, style, .attached_file, .post_ccls").remove();
  return decodeHtml(el.text()).replace(/\s+/g, " ").trim().slice(0, 2000);
}

export async function collectCommunity({ settings, log }) {
  // 뽐뿌는 서버 접속을 막아서 크롬 수집 도우미가 담당 (설정에서 서버 수집을 다시 켤 수 있음)
  const boards = (settings.boards || []).map((b) => ({ ...b, ad: boardAdapter(b.url) })).filter((b) => b.ad && (b.ad.channel !== "ppomppu" || settings.collect.serverPpomppu));
  if (!boards.length) return [];
  const seenDoc = await getState("community_seen");
  const out = [];
  let bodies = 0;
  const res = await pool(boards, 3, async (b) => {
    const seen = new Set(seenDoc[b.ad.key] || []);
    const first = !seenDoc[b.ad.key];
    const top = [];
    for (let p = 1; p <= 2; p++) {
      const rows = parseBoardList(await fetchHtml(b.ad.listUrl(p), { Referer: b.ad.listUrl(1) }), b.ad);
      // 감시용: 게시판 목록을 제대로 읽은 마지막 시각 (새 글 저장 여부와 별개)
      if (rows.length) (seenDoc._ok ||= {})[b.ad.channel] = Date.now();
      if (p === 1) top.push(...rows.map((r) => r.id));
      const fresh = rows.filter((r) => !seen.has(r.id));
      for (const r of fresh) {
        out.push({
          channel: b.ad.channel, title: r.title, desc: "", url: b.ad.articleUrl(r.id), source: b.name || b.ad.site,
          sourceId: b.ad.key, postedAt: r.date, requireMatch: true, via: "community", comments: r.comments, views: r.views,
        });
      }
      if (first || fresh.length < rows.length || !rows.length) break;
      await sleep(800 + Math.random() * 1200);
    }
    if (top.length) seenDoc[b.ad.key] = top.slice(0, 120);
    // 고장·정비 이야기로 보이는 새 글은 본문을 읽어 둠 (처음 읽는 게시판은 건너뜀)
    if (!first && b.ad.channel !== "ppomppu") {
      const want = out.filter((x) => x.sourceId === b.ad.key && (TROUBLE_TITLE.test(x.title) || (CAR_BOARD.has(b.ad.key) && !HAS_CAR.test(x.title)))).slice(0, BODY_MAX);
      for (const x of want) {
        try { x.desc = boardBody(await fetchHtml(x.url, { Referer: b.ad.listUrl(1) })); bodies++; } catch { /* 못 읽으면 제목만으로 */ }
        await sleep(700 + Math.random() * 900);
      }
    }
  });
  let fail = 0;
  for (const r of res) if (!r.ok) { fail++; if (fail <= 2) log.push(`커뮤니티: ${r.error.message}`); }
  await setState("community_seen", seenDoc);
  log.push(`커뮤니티 게시판 ${boards.length}곳, 새 글 ${out.length}건${bodies ? ` (본문 읽음 ${bodies})` : ""}${fail ? `, 실패 ${fail}` : ""}`);
  return out;
}

// 이미 저장된 게시판 글의 조회수 · 댓글수 채우기/새로 고치기 (목록 몇 쪽을 다시 읽어 글 주소로 찾음)
export async function refreshCommunityCounts({ settings, log, pages = 3 }) {
  const { db } = await import("../db.js");
  const { canonicalUrl, hash } = await import("../util.js");
  const boards = (settings.boards || []).map((b) => ({ ...b, ad: boardAdapter(b.url) })).filter((b) => b.ad && b.ad.channel !== "ppomppu");
  let found = 0, changed = 0;
  const touched = [];
  for (const b of boards) {
    for (let p = 1; p <= pages; p++) {
      let rows;
      try { rows = parseBoardList(await fetchHtml(b.ad.listUrl(p), { Referer: b.ad.listUrl(1) }), b.ad); } catch { break; }
      if (!rows.length) break;
      const withNum = rows.filter((r) => r.comments != null || r.views != null);
      const refs = withNum.map((r) => ({ r, ref: db.doc(`posts/${hash(canonicalUrl(b.ad.articleUrl(r.id)))}`) }));
      if (refs.length) {
        const snaps = await db.getAll(...refs.map((x) => x.ref));
        const batch = db.batch();
        let n = 0;
        snaps.forEach((s, i) => {
          if (!s.exists) return;
          found++;
          const { r } = refs[i];
          const d = s.data();
          const patch = {};
          if (r.comments != null && d.comments !== r.comments) patch.comments = r.comments;
          if (r.views != null && d.views !== r.views) patch.views = r.views;
          if (Object.keys(patch).length) { batch.update(s.ref, patch); n++; touched.push({ id: s.id, ...d, ...patch }); }
        });
        if (n) { await batch.commit(); changed += n; }
      }
      await sleep(700 + Math.random() * 900);
    }
  }
  if (touched.length) await (await import("../topStats.js")).updateTop(touched).catch(() => {});
  log.push(`게시판 조회수·댓글수: 저장된 글 ${found}건 확인, ${changed}건 새로 고침`);
}
