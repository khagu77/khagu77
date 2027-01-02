// 수집 도우미: 5분마다 뽐뿌 게시판 목록 + 관심 동호회 게시판 목록 + 네이버 검색(뉴스·블로그·카페)을 평소 크롬으로 보는 것처럼 읽어 새 글만 모니터링 시스템으로 보냄
importScripts("parse.js", "naver-parse.js");

const DEF = {
  on: true,
  endpoint: "https://hd-issue-monitor.web.app/api/ingest",
  token: "",
  boards: "car | 뽐뿌 자동차포럼\nfreeboard | 뽐뿌 자유게시판",
  every: 5,
};
const getCfg = async () => ({ ...DEF, ...(await chrome.storage.local.get(Object.keys(DEF))) });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// 모든 요청은 20초까지만 기다림 (응답이 안 오면 수집 전체가 멈춰 서버로 아무것도 못 보내던 문제)
const _fetch = self.fetch.bind(self);
const fetch = (u, o = {}) => _fetch(u, { ...o, signal: o.signal || AbortSignal.timeout(20000) });
// 지금 하는 단계 (팝업에 '수집 중 · 단계' 로 보임 → 멈춘 곳을 알 수 있음)
const step = (name) => chrome.storage.local.set({ step: { name, at: Date.now() } }).catch(() => {});
const boardsOf = (text) => String(text || "").split("\n").map((l) => l.trim()).filter(Boolean).map((l) => {
  const [id, name] = l.split("|").map((x) => x.trim());
  return { id, name: name || `뽐뿌 ${id}` };
}).filter((b) => /^[\w-]+$/.test(b.id));

async function schedule() {
  const c = await getCfg();
  await chrome.alarms.clear("collect");
  if (c.on) chrome.alarms.create("collect", { periodInMinutes: Math.max(3, Number(c.every) || 5), delayInMinutes: 0.2 });
}
chrome.runtime.onInstalled.addListener(schedule);
chrome.runtime.onStartup.addListener(schedule);
chrome.alarms.onAlarm.addListener((a) => { if (a.name === "collect") run().catch(() => {}); });

async function fetchList(id, page) {
  const r = await fetch(`https://www.ppomppu.co.kr/zboard/zboard.php?id=${encodeURIComponent(id)}&page=${page}`, { credentials: "include", cache: "no-store" });
  if (!r.ok) throw new Error(`뽐뿌 ${id} ${r.status}`);
  const buf = await r.arrayBuffer();
  const ct = r.headers.get("content-type") || "";
  const head = new TextDecoder("latin1").decode(buf.slice(0, 2048));
  const cs = (ct.match(/charset=([\w-]+)/i) || head.match(/charset=["']?([\w-]+)/i) || [])[1] || "utf-8";
  return new TextDecoder(/euc-kr|ks_c|cp949/i.test(cs) ? "euc-kr" : "utf-8").decode(buf);
}

// ── 네이버 검색 (시스템이 정해 준 검색어를 돌아가며, 사람이 검색하는 속도로) ──
const h8 = (s) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0; return h.toString(36); };

async function remoteConfig(c) {
  const { rc } = await chrome.storage.local.get("rc");
  if (rc && Date.now() - rc.at < 4 * 60e3) return rc.cfg; // 뉴스 댓글수 대기열 때문에 자주 받음
  const r = await fetch(c.endpoint, { headers: { Authorization: `Bearer ${c.token}` } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `시스템 응답 ${r.status}`);
  await chrome.storage.local.set({ rc: { at: Date.now(), cfg: j } });
  return j;
}

async function ensureOffscreen() {
  if (await chrome.offscreen.hasDocument()) return;
  await chrome.offscreen.createDocument({ url: "offscreen.html", reasons: ["DOM_PARSER"], justification: "네이버 검색 결과 화면 읽기" });
}

// 카페 이름 사전: 카페 주소 ID(소문자) 또는 '#카페 번호' → { club, num, name }
// 검색 화면에 카페 이름이 없을 때 카페 첫 화면 제목("이름 : 네이버 카페")에서 찾아 기억해 둠 (한 번에 몇 곳씩만)
async function cafeDict() { return (await chrome.storage.local.get("cafeDict")).cafeDict || {}; }
function remember(dict, club, num, name) {
  const e = { club: club || dict[`#${num}`]?.club || "", num: num || dict[String(club).toLowerCase()]?.num || "", name: name || "" };
  if (e.club) dict[e.club.toLowerCase()] = { ...(dict[e.club.toLowerCase()] || {}), ...Object.fromEntries(Object.entries(e).filter(([, v]) => v)) };
  if (e.num) dict[`#${e.num}`] = { ...(dict[`#${e.num}`] || {}), ...Object.fromEntries(Object.entries(e).filter(([, v]) => v)) };
}
// 카페 이름 찾기: ① 네이버 카페 안내 정보(JSON) ② 카페 첫 화면 제목 · og:title
async function lookupCafe(dict, club) {
  let name = "", num = "";
  try {
    const r = await fetch(`https://apis.naver.com/cafe-web/cafe2/CafeGateInfo.json?cluburl=${encodeURIComponent(club)}`, { credentials: "include", cache: "no-store" });
    if (r.ok) {
      const t = await r.text();
      name = (t.match(/"cafeName"\s*:\s*"([^"]{1,80})"/) || t.match(/"clubName"\s*:\s*"([^"]{1,80})"/) || [])[1] || "";
      num = (t.match(/"(?:cafeId|clubId|clubid)"\s*:\s*"?(\d{3,})/) || [])[1] || "";
      if (name) name = JSON.parse(`"${name}"`);
    }
  } catch {}
  if (!name) {
    const r = await fetch(`https://cafe.naver.com/${encodeURIComponent(club)}`, { credentials: "include", cache: "no-store" });
    if (!r.ok) return;
    const html = await r.text();
    name = (html.match(/<title>\s*([^<]+?)\s*:\s*네이버\s*카페\s*<\/title>/i) || html.match(/property=["']og:title["']\s+content=["']([^"']+)["']/i) || html.match(/content=["']([^"']+)["']\s+property=["']og:title["']/i) || [])[1] || "";
    if (/^네이버\s*카페$/.test(name.trim())) name = "";
    num ||= (html.match(/g_sClubId\s*=\s*["'](\d+)["']/) || html.match(/["']?clubid["']?\s*[:=]\s*["']?(\d{4,})/i) || [])[1] || "";
  }
  remember(dict, club, num, name.replace(/\s*:\s*네이버\s*카페$/, "").trim());
}

async function collectNaver(cfg, items, status, names) {
  const n = cfg.naver || {};
  if (!n.on || !n.queries?.length || !n.kinds?.length) return;
  const st = await chrome.storage.local.get(["naverCursor", "naverSeen", "naverPauseUntil"]);
  if (st.naverPauseUntil > Date.now()) { status.naver = `네이버 잠시 쉼 (${Math.ceil((st.naverPauseUntil - Date.now()) / 60000)}분)`; return; }
  // 언론 전용 줄(시스템이 newsLane 을 주면): 언론은 따로 더 자주 — ① 사고 핵심 검색어(화재·급발진·시동꺼짐…) ② 그 밖의 사고 검색어 ③ 차종·브랜드(5개씩 묶어 | 검색)
  //  나머지 순번(블로그·카페)은 남은 횟수로 → 한 번에 네이버에 보내는 검색 횟수는 예전과 같음
  const lane = n.newsLane && n.kinds.includes("news") ? n.newsLane : null;
  const kinds = lane ? n.kinds.filter((k) => k !== "news") : n.kinds;
  const calls = [];
  for (const q of n.queries) for (const k of kinds) calls.push({ q, k });
  let i = calls.length ? (st.naverCursor || 0) % calls.length : 0;
  const seen = st.naverSeen || {};
  const perRun = Math.max(3, Math.min(30, Number(n.perRun) || 12));
  const dict = await cafeDict();
  for (const c of cfg.favCafes || []) if (!dict[String(c.id).toLowerCase()]?.name) remember(dict, c.id, "", c.name);
  const unknown = new Set();
  await ensureOffscreen();
  let done = 0;
  let got = 0;
  let laneGot = 0;
  let blocked = false;
  const searchOne = async (k, q, page = 1, laneHit = false) => {
    const r = await fetch(HDNaver.searchUrl(k, q, page), { credentials: "include", cache: "no-store" });
    const html = await r.text();
    if (HDNaver.isBlocked(html, r.status)) {
      await chrome.storage.local.set({ naverPauseUntil: Date.now() + 30 * 60e3 });
      status.naver = "네이버가 잠시 막음 → 30분 쉼";
      blocked = true;
      return;
    }
    const { rows = [] } = await chrome.runtime.sendMessage({ target: "offscreen", type: "parseNaver", html, kind: k });
    const sk = page > 1 ? `${k}|${q}|p${page}` : `${k}|${q}`;
    const prev = new Set(seen[sk] || []);
    for (const row of rows) {
      if (k === "cafe") {
        const num = (row.url.match(/cafes\/(\d+)\/articles/) || [])[1] || "";
        const art = (row.url.match(/articles\/(\d+)/) || [])[1] || "";
        if (row.source) remember(dict, row.club, num, row.source);
        const e = (row.club && dict[row.club.toLowerCase()]) || (num && dict[`#${num}`]) || null;
        if (!row.club && e?.club) { row.club = e.club; if (art) row.url = `https://cafe.naver.com/${e.club}/${art}`; }
        if (!row.source && e?.name) row.source = e.name;
        if (!row.source && row.club) unknown.add(row.club);
      }
      const hh = h8(row.url);
      if (prev.has(hh)) continue;
      got++;
      if (laneHit) laneGot++;
      items.push({
        channel: k, title: row.title, desc: row.snippet, url: row.url, extUrl: row.extUrl, source: row.source,
        sourceId: k === "cafe" ? row.club : k === "blog" ? row.owner : "", postedAt: row.date, fromSearch: true, query: q,
      });
    }
    seen[sk] = rows.map((row) => h8(row.url)).slice(0, 40);
    done++;
    await sleep(2500 + Math.random() * 3000); // 사람이 검색하는 정도의 간격
  };
  let budget = perRun;
  if (lane) {
    const lc = (await chrome.storage.local.get("newsLaneCur")).newsLaneCur || {};
    const take = async (name, list, n) => {
      if (!list?.length) return;
      let c = (lc[name] || 0) % list.length;
      for (let x = 0; x < Math.min(n, list.length) && budget > 0 && !blocked; x++) {
        const e = typeof list[c] === "string" ? { q: list[c], pages: 1 } : list[c];
        c = (c + 1) % list.length;
        for (let pg = 1; pg <= Math.min(2, e.pages || 1) && budget > 0 && !blocked; pg++) { budget--; await searchOne("news", e.q, pg, true); }
      }
      lc[name] = c;
    };
    const sl = lane.slots || {};
    await take("top", lane.top, sl.top ?? 2);
    await take("core", lane.core, sl.core ?? 2);
    await take("acc", lane.acc, sl.acc ?? 1);
    await take("rest", lane.rest, sl.rest ?? 3);
    await chrome.storage.local.set({ newsLaneCur: lc });
  }
  for (let x = 0; x < Math.min(budget, calls.length) && !blocked; x++) {
    const { q, k } = calls[i];
    i = (i + 1) % calls.length;
    await searchOne(k, q);
  }
  // 이름 모르는 카페 · 번호 모르는 관심 동호회를 몇 곳씩 알아 둠 (다음 수집부터 이름 표시·관심 동호회 확인)
  const favNoNum = (cfg.favCafes || []).map((c) => c.id).filter((id) => !dict[String(id).toLowerCase()]?.num);
  const ask = (cfg.cafeLookup || []).filter((club) => !dict[String(club).toLowerCase()]?.name);
  for (const club of [...new Set([...unknown].slice(0, 5).concat(ask.slice(0, 15), favNoNum.slice(0, 6)))]) {
    try { await lookupCafe(dict, club); } catch {}
    await sleep(800 + Math.random() * 900);
  }
  // 시스템이 물어본 카페 · 이번에 이름을 안 카페 → 시스템의 카페 이름 장부로 (이미 저장된 글의 이름도 채워짐)
  const sentNames = (await chrome.storage.local.get("cafeNamesSent")).cafeNamesSent || {};
  for (const [k, e] of Object.entries(dict)) {
    if (k.startsWith("#") || !e.name || !e.club) continue;
    if (sentNames[k] !== e.name || (cfg.cafeLookup || []).map((x) => String(x).toLowerCase()).includes(k)) names[e.club] = e.name;
    if (Object.keys(names).length >= 200) break;
  }
  await chrome.storage.local.set({ naverCursor: i, naverSeen: seen, cafeDict: dict });
  status.naver ||= `네이버 검색 ${done}회 (블로그·카페 ${calls.length}개 중${lane ? ` · 언론 전용 새 글 ${laneGot}건` : ""}), 새 글 ${got}건`;
}

// ── 관심 동호회 게시판 목록: 검색에 안 나오는 글(검색 비노출 게시판·검색어 없는 글)도 받도록 로그인된 크롬으로 최신 글 목록을 읽음 ──
//  한 번에 6곳까지 돌아가며 · 새 글만 · 본문 앞부분은 한 번에 8건까지 (정비·응대 글은 제목만으로 알 수 없어서) · 막히면 30분 쉼
//  시스템은 이슈 글만 저장함
const FAV_PRI = /블루\s*핸즈|하이\s*테크|센터|정비|서비스|카\s*마|딜러|영업|수리|교체|결함|고장|불량|누수|소음|경고|오류|리콜|보증|부품|재고|입고|냉각|부동액|라디|iccu|충전|배터리|화재|사고|급발진|시동|불만|최악|황당|답답|그냥\s*타/i;
async function cafeListRows(num) {
  const urls = [
    `https://apis.naver.com/cafe-web/cafe2/ArticleListV2dot1.json?search.clubid=${num}&search.queryType=lastArticle&search.menuid=&search.page=1&search.perPage=50`,
    `https://apis.naver.com/cafe-web/cafe-boardlist-api/v1/cafes/${num}/menus/0/articles?page=1&pageSize=50&sortBy=TIME&viewType=L`,
  ];
  let last = "";
  for (const u of urls) {
    const r = await fetch(u, { credentials: "include", cache: "no-store" });
    if (r.status === 429 || r.status === 403) return { blocked: true, err: `HTTP ${r.status}` };
    if (!r.ok) { last = `HTTP ${r.status}`; continue; }
    const j = await r.json().catch(() => null);
    const list = j?.message?.result?.articleList || j?.result?.articleList || [];
    const rows = list.map((a) => a?.item || a).filter((a) => a && a.articleId && a.subject).map((a) => ({
      aid: String(a.articleId), title: String(a.subject).replace(/<[^>]+>/g, "").replace(/&[a-z#0-9]+;/gi, " ").trim(),
      at: Number(a.writeDateTimestamp || a.writeDate) || null, views: Number.isFinite(+a.readCount) ? +a.readCount : null, comments: Number.isFinite(+a.commentCount) ? +a.commentCount : null,
      notice: !!(a.noticeArticle || a.isNotice || a.notice),
    }));
    if (rows.length) return { rows };
    last = "목록 비어 있음";
  }
  return { rows: [], err: last };
}
async function cafeBody(num, aid) {
  const r = await fetch(`https://apis.naver.com/cafe-web/cafe-articleapi/v2.1/cafes/${num}/articles/${aid}?useCafeId=true`, { credentials: "include", cache: "no-store" });
  if (r.status === 429 || r.status === 403) return { blocked: true };
  if (!r.ok) return {};
  const j = await r.json().catch(() => null);
  const h = String(j?.result?.article?.contentHtml || "");
  return { text: h.replace(/<(script|style)[\s\S]*?<\/\1>/gi, " ").replace(/<br\s*\/?>|<\/p>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, " ").trim().slice(0, 1500) };
}
async function collectFavCafes(cfg, items, status) {
  const favs = cfg.favCafeList === false ? [] : cfg.favCafes || [];
  if (!favs.length) return;
  const st = await chrome.storage.local.get(["favCur", "favSeen", "favPauseUntil"]);
  if (st.favPauseUntil > Date.now()) { status.fav = `관심 동호회 목록 잠시 쉼 (${Math.ceil((st.favPauseUntil - Date.now()) / 60000)}분)`; return; }
  const dict = await cafeDict();
  const seen = st.favSeen || {};
  let cur = (st.favCur || 0) % favs.length;
  const fresh = [];
  let read = 0, noNum = 0, errs = [], blocked = false;
  const t0 = Date.now(); // 동호회 목록 단계는 70초까지만 (나머지는 다음 차례)
  for (let x = 0; x < Math.min(6, favs.length) && !blocked && Date.now() - t0 < 70e3; x++) {
    const c = favs[cur]; cur = (cur + 1) % favs.length;
    const club = String(c.id || "").toLowerCase();
    if (!dict[club]?.num && noNum < 2) { try { await lookupCafe(dict, club); } catch {} await sleep(800 + Math.random() * 900); }
    const num = dict[club]?.num;
    if (!num) { noNum++; continue; } // 카페 번호를 못 알아냄 (다음 차례에 다시)
    const { rows = [], err, blocked: b } = await cafeListRows(num);
    if (b) { blocked = true; errs.push(`${c.name || club} ${err}`); break; }
    if (err) errs.push(`${c.name || club} ${err}`);
    read++;
    const first = !seen[club];
    const prev = new Set(seen[club] || []);
    const cut = Date.now() - 6 * 3600e3; // 처음 읽는 카페는 최근 6시간 글만
    for (const r of rows) {
      if (prev.has(r.aid) || r.notice) continue;
      if (first && !(r.at && r.at >= cut)) continue;
      fresh.push({ c, club, num, r });
    }
    if (rows.length) seen[club] = [...new Set([...rows.map((r) => r.aid), ...(seen[club] || [])])].slice(0, 300);
    await sleep(1500 + Math.random() * 1500);
  }
  // 본문 앞부분: 정비·결함 말이 제목에 있는 글부터 8건까지
  fresh.sort((a, b) => (FAV_PRI.test(b.r.title) ? 1 : 0) - (FAV_PRI.test(a.r.title) ? 1 : 0));
  let bodies = 0;
  for (const f of fresh) {
    let desc = "";
    if (!blocked && bodies < 8 && Date.now() - t0 < 100e3) {
      const res = await cafeBody(f.num, f.r.aid).catch(() => ({}));
      if (res.blocked) blocked = true;
      else { desc = res.text || ""; bodies++; await sleep(1000 + Math.random() * 1200); }
    }
    items.push({
      channel: "cafe", title: f.r.title, desc, url: `https://cafe.naver.com/${f.club}/${f.r.aid}`, source: f.c.name || dict[f.club]?.name || "", sourceId: f.club,
      postedAt: f.r.at ? new Date(f.r.at).toISOString() : null, views: f.r.views, comments: f.r.comments, favList: true,
    });
  }
  if (blocked) await chrome.storage.local.set({ favPauseUntil: Date.now() + 30 * 60e3 });
  await chrome.storage.local.set({ favCur: cur, favSeen: seen, cafeDict: dict });
  status.fav = `관심 동호회 목록 ${read}곳, 새 글 ${fresh.length}건 (본문 ${bodies})${noNum ? ` · 번호 모름 ${noNum}` : ""}${blocked ? " · 막혀서 30분 쉼" : ""}${errs.length ? ` · 오류 ${errs.slice(0, 2).join(", ")}` : ""}`;
}

// ── 네이버 뉴스 댓글 수: 시스템이 물어본 이슈 기사를 배경 탭에서 실제로 열어, 화면에 표시된 댓글 수를 읽음 ──
// (사람이 기사를 여는 것과 같음 · 블로그/카페는 하지 않음)
function readCommentCount() {
  const pick = (el) => { const m = String(el?.textContent || "").replace(/,/g, "").match(/\d+/); return m ? +m[0] : null; };
  const sels = ["#comment_count", ".media_end_head_cmtcount_button", "[class*='cmtcount'] [class*='count']", "[class*='cmtcount']", ".u_cbox_count", "[data-comment-count]"];
  if (document.querySelector(".nocmt_p")) return 0; // 언론사 정책으로 댓글을 받지 않는 기사
  for (const s of sels) {
    const el = document.querySelector(s);
    if (!el) continue;
    if (el.dataset?.commentCount && /^\d+$/.test(el.dataset.commentCount)) return +el.dataset.commentCount;
    const n = pick(el);
    if (n !== null) return n;
    // '댓글' 글자만 있고 숫자가 없음: 숫자는 화면이 뜬 뒤 1~3초 늦게 채워지고, 댓글이 0개여도 이렇게 보임
    // → 바로 0으로 정하지 않고 끝까지 기다려 본 뒤에도 숫자가 없을 때만 0 (예전엔 곧바로 0을 적어 대부분 0으로 잘못 저장됨)
    if (/댓글/.test(el.textContent || "")) return "maybe0";
  }
  return null;
}
async function waitTabLoaded(tabId, ms = 15000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const t = await chrome.tabs.get(tabId).catch(() => null);
    if (!t) return false;
    if (t.status === "complete") return true;
    await sleep(400);
  }
  return false;
}
// 시스템이 물어본 글을 지금 크롬 창에 '보이지 않는 배경 탭'으로 하나씩 열어 화면에서 값을 읽고 바로 닫음
// (창이 하나도 없을 때만 최소화 창 사용) · allFrames: 카페 글처럼 본문이 틀(iframe) 안에 있을 때
async function readInTabs(list, urlOf, func, { allFrames = false, tries = 8 } = {}) {
  const res = {};
  let win = null, tabId = null, ok = 0, fail = 0, lastErr = "";
  try {
    for (const a of list) {
      const url = urlOf(a);
      try {
        if (!tabId || !win) {
          const host = await chrome.windows.getLastFocused({ windowTypes: ["normal"] }).catch(() => null);
          if (host?.id && !host.incognito) {
            const t = await chrome.tabs.create({ windowId: host.id, url, active: false, pinned: false, index: 9999 });
            tabId = t.id;
            chrome.tabs.update(tabId, { autoDiscardable: false, muted: true }).catch(() => {});
          } else {
            win = await chrome.windows.create({ url, state: "minimized", focused: false });
            tabId = win.tabs[0].id;
          }
        } else {
          await chrome.tabs.update(tabId, { url });
        }
        await waitTabLoaded(tabId);
        let v = null;
        for (let k = 0; k < tries && (v === null || v === "maybe0"); k++) { // 값은 화면이 뜬 뒤 조금 늦게 채워짐
          await sleep(700);
          const rs = await chrome.scripting.executeScript({ target: { tabId, allFrames }, func }).catch(() => []);
          v = rs.map((r) => r?.result).find((x) => x !== null && x !== undefined) ?? v;
        }
        if (v === "maybe0") v = 0; // 끝까지 숫자가 안 나오면 정말 0개
        if (v === null) throw new Error("화면에서 값을 못 찾음");
        res[a.id] = v; ok++;
      } catch (e) { fail++; lastErr = e.message; res[a.id] = null; }
      // 배경 탭은 글마다 읽자마자 바로 닫음
      if (tabId && !win) { await chrome.tabs.remove(tabId).catch(() => {}); tabId = null; }
      await sleep(800 + Math.random() * 1200);
    }
  } finally {
    if (win) await chrome.windows.remove(win.id).catch(() => {});
    else if (tabId) await chrome.tabs.remove(tabId).catch(() => {});
  }
  return { res, ok, fail, lastErr };
}

async function collectNewsComments(cfg, out, status) {
  const list = (cfg.newsComments || []).slice(0, 6);
  if (!list.length) return;
  const { res, ok, fail, lastErr } = await readInTabs(list, (a) => `https://n.news.naver.com/mnews/article/${a.oid}/${a.aid}`, readCommentCount);
  for (const [id, n] of Object.entries(res)) if (n !== null) out[id] = n;
  status.news = `뉴스 댓글수 ${ok}건${fail ? ` (못 읽음 ${fail}: ${lastErr})` : ""}`;
}

// ── 구글·언론사 주소로 들어온 이슈 기사의 네이버 뉴스 판 찾기: 기사 제목으로 네이버 뉴스를 검색해 결과(네이버 뉴스 주소가 있는 것)를 시스템에 넘김 · 같은 기사인지는 시스템이 고름 ──
async function collectNewsFind(cfg, out, status) {
  const list = (cfg.newsFind || []).slice(0, 3);
  if (!list.length) return;
  const { naverPauseUntil } = await chrome.storage.local.get("naverPauseUntil");
  if (naverPauseUntil > Date.now()) return;
  await ensureOffscreen();
  let n = 0;
  for (const a of list) {
    const r = await fetch(HDNaver.searchUrl("news", a.q), { credentials: "include", cache: "no-store" });
    const html = await r.text();
    if (HDNaver.isBlocked(html, r.status)) { await chrome.storage.local.set({ naverPauseUntil: Date.now() + 30 * 60e3 }); break; }
    const { rows = [] } = await chrome.runtime.sendMessage({ target: "offscreen", type: "parseNaver", html, kind: "news" });
    out[a.id] = rows.filter((x) => /n\.news\.naver\.com\/mnews\/article\//.test(x.url)).slice(0, 20).map((x) => ({ title: x.title, url: x.url, extUrl: x.extUrl || "" }));
    n++;
    await sleep(2500 + Math.random() * 3000);
  }
  status.find = `네이버판 찾기 ${n}건`;
}

// ── 동호회 이슈 글 작성자 닉네임 (시스템이 닉네임 속 지역명으로 지역을 추정) ──
function readCafeNick() {
  const sels = [".ArticleWriterProfile .nickname", ".WriterInfo .nickname", ".article_writer .nickname", ".nick_box .nickname", ".profile_area .nickname", "[class*='WriterInfo'] [class*='nick']", ".writer .nick"]; // 댓글 단 사람 닉네임이 잘못 잡히지 않게 글쓴이 자리만
  for (const s of sels) {
    const el = document.querySelector(s);
    const t = String(el?.textContent || "").replace(/\s+/g, " ").trim();
    if (t && t.length <= 40) return t;
  }
  return null;
}
async function collectCafeAuthors(cfg, out, status) {
  const list = (cfg.cafeAuthors || []).slice(0, 6);
  if (!list.length) return;
  const { res, ok, fail } = await readInTabs(list, (a) => a.url, readCafeNick, { allFrames: true, tries: 6 });
  for (const [id, v] of Object.entries(res)) out[id] = v || ""; // 못 읽은 글은 "" → 시스템이 나중에 다시 물어봄
  status.cafeNick = `동호회 닉네임 ${ok}건${fail ? ` (못 읽음 ${fail})` : ""}`;
}

let running = false;
async function run() {
  if (running && Date.now() - running < 8 * 60e3) return { skipped: true };
  running = Date.now();
  const status = { at: Date.now(), sent: 0, created: 0, error: "", naver: "", ppomppu: "" };
  try {
    const c = await getCfg();
    if (!c.on) return status;
    if (!c.token) throw new Error("수집 토큰을 넣어 주세요 (시스템 → 설정 → API 키 → 크롬 수집 도우미)");
    const { seen = {} } = await chrome.storage.local.get("seen");
    const items = [];
    const cafeNames = {};
    const newsComments = {};
    const cafeAuthors = {};
    const counts = [];
    const debugRows = [];
    let rcfg = {};
    try {
      rcfg = await remoteConfig(c);
      await step("네이버 검색"); await collectNaver(rcfg, items, status, cafeNames);
    } catch (e) {
      status.naver = `네이버 오류: ${e.message || e}`;
    }
    await step("관심 동호회 목록"); try { await collectFavCafes(rcfg, items, status); } catch (e) { status.fav = `관심 동호회 목록 오류: ${e.message || e}`; }
    const newsFind = {};
    await step("네이버판 찾기"); try { await collectNewsFind(rcfg, newsFind, status); } catch (e) { status.find = `네이버판 찾기 오류: ${e.message || e}`; }
    await step("뉴스 댓글수"); try { await collectNewsComments(rcfg, newsComments, status); } catch (e) { status.news = `뉴스 댓글수 오류: ${e.message || e}`; }
    await step("동호회 닉네임"); try { await collectCafeAuthors(rcfg, cafeAuthors, status); } catch (e) { status.cafeNick = `동호회 닉네임 오류: ${e.message || e}`; }
    const before = items.length;
    await step("뽐뿌 게시판"); let boardsRead = 0;
    for (const b of boardsOf(c.boards)) {
      boardsRead++;
      const prev = new Set(seen[b.id] || []);
      const first = !seen[b.id];
      const top = [];
      for (let page = 1; page <= 2; page++) {
        let html = "";
        try { html = await fetchList(b.id, page); } catch (e) { status.ppErr = `${e.message || e}`; break; } // 뽐뿌 오류는 그 게시판만 건너뜀 (예전엔 수집 전체가 멈춰 아무것도 못 보냄)
        const rows = HDParse.parsePpomppuList(html, b.id);
        if (page === 1) top.push(...rows.map((r) => r.no));
        // 이미 저장된 글도 목록에 보이는 조회수·댓글수로 계속 고침
        for (const r of rows) if (r.views !== null || r.comments !== null) counts.push({ channel: "ppomppu", title: r.title, url: `https://www.ppomppu.co.kr/zboard/view.php?id=${b.id}&no=${r.no}`, source: b.name, sourceId: `ppomppu:${b.id}`, views: r.views, comments: r.comments });
        // 게시판 목록 모양 점검: 하루 한 번, 게시판마다 첫 두 줄 모양과 읽은 결과를 시스템에 남김 (조회수 못 읽는 게시판 고치려고)
        if (page === 1 && rows.length) {
          const { dbgSent2: dbgSent = {} } = await chrome.storage.local.get("dbgSent2");
          const today = new Date().toISOString().slice(0, 10);
          if (dbgSent[b.id] !== today) {
            debugRows.push({ board: b.id, stat: `줄 ${rows.length} · 조회수 ${rows.filter((r) => r.views !== null).length} · 댓글 ${rows.filter((r) => r.comments !== null).length}`, html: rows.slice(0, 2).map((r) => r.row).join(" ||| ").slice(0, 5000) });
            dbgSent[b.id] = today; await chrome.storage.local.set({ dbgSent2: dbgSent });
          }
        }
        const fresh = rows.filter((r) => !prev.has(r.no));
        for (const r of fresh) {
          items.push({
            channel: "ppomppu", title: r.title, url: `https://www.ppomppu.co.kr/zboard/view.php?id=${b.id}&no=${r.no}`,
            source: b.name, sourceId: `ppomppu:${b.id}`, postedAt: r.date ? r.date.toISOString() : null, comments: r.comments, views: r.views,
          });
        }
        if (first || fresh.length < rows.length || !rows.length) break;
        await sleep(1500 + Math.random() * 1500);
      }
      if (top.length) seen[b.id] = [...new Set([...top, ...(seen[b.id] || [])])].slice(0, 300);
      await sleep(1000 + Math.random() * 1500);
    }
    status.ppomppu = `뽐뿌 게시판 ${boardsRead}곳, 새 글 ${items.length - before}건${status.ppErr ? ` · 오류 ${status.ppErr}` : ""}`;
    if (items.length || Object.keys(cafeNames).length || Object.keys(newsComments).length || Object.keys(newsFind).length || Object.keys(cafeAuthors).length || counts.length || debugRows.length) {
      await step("시스템으로 보내기");
      const r = await fetch(c.endpoint, {
        signal: AbortSignal.timeout(90000), // 시스템이 글이 많을 때 20초를 넘기기도 해서 (1.8.2~)
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${c.token}` },
        body: JSON.stringify({ items, counts: counts.slice(0, 300), debugRows, cafeNames, newsComments, newsFind, cafeAuthors, client: `수집 도우미 ${chrome.runtime.getManifest().version}`, naver: [status.naver, status.fav, status.find, status.news, status.cafeNick].filter(Boolean).join(" · ") }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || `시스템 응답 ${r.status}`);
      status.sent = items.length;
      if (Object.keys(cafeNames).length) {
        const { cafeNamesSent = {} } = await chrome.storage.local.get("cafeNamesSent");
        await chrome.storage.local.set({ cafeNamesSent: { ...cafeNamesSent, ...Object.fromEntries(Object.entries(cafeNames).map(([k, v]) => [k.toLowerCase(), v])) } });
      }
      status.created = j.created || 0;
    }
    await chrome.storage.local.set({ seen });
  } catch (e) {
    status.error = e.message || String(e);
  } finally {
    running = false;
    await chrome.storage.local.remove("step").catch(() => {});
    const { log = [] } = await chrome.storage.local.get("log");
    await chrome.storage.local.set({ last: status, log: [status, ...log].slice(0, 20) });
    chrome.action.setBadgeText({ text: status.error ? "!" : status.created ? String(status.created) : "" });
    chrome.action.setBadgeBackgroundColor({ color: status.error ? "#d93a3b" : "#1f5fd6" });
  }
  return status;
}

chrome.runtime.onMessage.addListener((msg, _s, reply) => {
  if (typeof msg !== "string") return false; // offscreen 문서용 메시지는 무시
  if (msg === "runNow") { run().then(reply); return true; }
  if (msg === "reschedule") { schedule().then(() => reply(true)); return true; }
  return false;
});
