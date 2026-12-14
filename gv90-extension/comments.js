// GV90 댓글 수집 화면
//  데일리 DB 에 저장한 게시글 중 고른 글의 댓글을 채널별로 모은다 (이슈 모니터링 보고서와 같은 수집 모듈)
//   · 언론: 네이버 뉴스 댓글 상자(답글 포함) · 언론사 자체 사이트 기사는 네이버 댓글이 없어 건너뜀
//   · 동호회: 카페 글을 사람처럼 천천히 열어 읽음 (안 보이면 네이버 검색 경유 · 그래도 안 보이면 패스)
//   · 유튜브: 댓글·답글
//   · 자동차 커뮤니티: 받아 온 화면 → 모자라면 뒤쪽 탭으로 열어 '더보기'까지 · 뽐뿌는 댓글 목록(comment.php) 전체읽기
//  댓글 성향은 무료 분석(단어 사전)이 기본, 필요하면 Claude AI 로 추가 분석. 데일리 DB 에 바로 저장.

let settings = null;
let posts = []; // 화면에 보이는 게시글 (DB 게시물 + checked)
let comments = []; // 화면에 보이는 게시글들의 댓글 (DB)
let running = false;
let stopRequested = false;
let pendingXlsx = null;
let heartbeat = null;
isWorking = () => running;

function log(text, cls = "") {
  const box = $("#log");
  box.hidden = false;
  box.append(el("div", { class: cls, text: `${fmtDateTime(new Date()).slice(11)} ${korMsg(text)}` }));
  box.scrollTop = box.scrollHeight;
}

function setSummary(text, cls = "") {
  $("#summary").textContent = text;
  $("#summary").className = `summary ${cls}`;
}

function markRunning(on) {
  clearInterval(heartbeat);
  if (on) {
    const beat = () => chrome.storage.local.set({ gvRunHeartbeat: { at: Date.now() } }).catch(() => {});
    beat();
    heartbeat = setInterval(beat, 30000);
  } else chrome.storage.local.remove("gvRunHeartbeat").catch(() => {});
}

async function checkLogin() {
  let ok = false;
  try {
    ok = !!(await chrome.cookies.get({ url: "https://www.naver.com/", name: "NID_AUT" }));
  } catch {}
  const box = $("#login");
  box.textContent = "";
  if (ok) box.append(el("span", { class: "hint ok", text: "✔ 네이버 로그인됨" }));
  else box.append("⚠ 네이버에 로그인돼 있지 않습니다. 카페 댓글 수집 전에 ", el("a", { href: "https://nid.naver.com/nidlogin.login", target: "_blank", text: "네이버 로그인" }), " 해 주세요.");
  return ok;
}

// ---------------------------------------------------------------------------
// 게시글 목록
// ---------------------------------------------------------------------------

async function loadPosts() {
  const n = +$("#scope").value;
  const days = (await listDays()).map((d) => d.day); // 최신순
  const pick = new Set(n ? days.slice(0, n) : days);
  const ch = $("#chFilter").value;
  const only = $("#onlyWithComments").checked;
  const prev = new Map(posts.map((p) => [p.key, p.checked]));
  posts = (await allPosts())
    .filter((p) => pick.has(p.day) && (!ch || p.channel === ch) && (!only || p.ccount == null || p.ccount > 0 || p.commentStatus?.n > 0))
    .sort((a, b) => b.day.localeCompare(a.day) || CH_ORDER_C.indexOf(a.channel) - CH_ORDER_C.indexOf(b.channel) || (a.date || 0) - (b.date || 0))
    .map((p) => ({ ...p, checked: prev.has(p.key) ? prev.get(p.key) : canCollect(p) && !p.commentStatus?.ok }));
  const keys = new Set(posts.map((p) => p.key));
  comments = (await allComments()).filter((c) => keys.has(c.postKey));
  renderPosts();
  renderComments();
}

const CH_ORDER_C = ["언론", "유튜브", "동호회", "자동차 커뮤니티"];

// 이 글의 댓글을 읽을 수 있는지 (언론사 자체 사이트 기사는 네이버 댓글이 없음)
function canCollect(p) {
  if (p.channel === "언론") return !!newsIds(p.url);
  return true;
}

// 수집 상태 뱃지 (둥근 상자): 수집 전 · 대기 · 수집 중(깜빡임) · ✔ 완료 N개 · ✖ 실패 · 댓글 없음 · 해당 없음
function statusText(p) {
  const st = p.commentStatus;
  const badge = (cls, text, title = "") => el("span", { class: `stb ${cls}`, text, title });
  if (!canCollect(p)) return badge("st-na", "해당 없음", "언론사 사이트 기사 (네이버 댓글 없음)");
  if (p.live === "run") return badge("st-run", "⏳ 수집 중");
  if (p.live === "wait") return badge("st-wait", "대기", "이번 수집에서 차례를 기다리는 중");
  if (!st) return badge("st-before", "수집 전");
  if (!st.ok) return el("span", {}, badge("st-err", "✖ 실패", `${fmtDateTime(st.at)} · ${st.msg || "실패"}`), el("div", { class: "hint err st-msg", text: st.msg || "" }));
  if (!st.n) return badge("st-zero", "✔ 댓글 없음", `${fmtDateTime(st.at)} 수집`);
  return badge("st-ok", `✔ 완료 ${st.n.toLocaleString()}개`, `${fmtDateTime(st.at)} 수집${st.how ? ` · ${st.how}` : ""}`);
}

// 수집하는 동안 그 글 줄의 상태·댓글 성향만 바로 바꿈
const rowCells = new Map(); // post key → { st, senti, tr }
function refreshRow(p) {
  const r = rowCells.get(p.key);
  if (!r) return;
  r.st.replaceChildren(statusText(p));
  r.senti.replaceChildren(...[miniSenti(comments.filter((c) => c.postKey === p.key))].filter(Boolean));
  r.tr.classList.toggle("running", p.live === "run");
  r.tr.classList.toggle("off", !p.checked && !p.live);
}

function miniSenti(list) {
  if (!list.length) return null;
  const n = list.length;
  const box = el("div", { style: "display:flex;gap:2px;height:9px;width:120px;border-radius:3px;overflow:hidden", title: SENTIMENTS.map((s) => `${s} ${list.filter((c) => c.sentiment === s).length}`).join(" · ") });
  const color = { 긍정: "var(--pos)", 중립: "var(--neu)", 부정: "var(--neg)", 단순비난: "var(--blame)" };
  for (const s of SENTIMENTS) {
    const k = list.filter((c) => c.sentiment === s).length;
    if (k) box.append(el("div", { style: `flex:${k};background:${color[s]}` }));
  }
  const bad = list.filter((c) => c.sentiment === "부정" || c.sentiment === "단순비난").length;
  return el("div", {}, box, el("div", { class: "hint", text: `부정+단순비난 ${Math.round((bad / n) * 100)}%` }));
}

function renderPosts() {
  const tb = $("#postTable tbody");
  tb.textContent = "";
  rowCells.clear();
  for (const p of posts) {
    const mine = comments.filter((c) => c.postKey === p.key);
    const cb = el("input", { type: "checkbox", checked: p.checked, disabled: !canCollect(p), onchange: (e) => { p.checked = e.target.checked; updatePostCount(); } });
    const stCell = el("td", { class: "nowrap" }, statusText(p));
    const sentiCell = el("td", {}, miniSenti(mine));
    const tr = el("tr", { class: `${p.checked || p.live ? "" : "off"}${p.live === "run" ? " running" : ""}` },
        el("td", {}, cb),
        el("td", { class: "nowrap", text: prettyDay(p.day).slice(5) }),
        el("td", {}, chChip(p.channel)),
        el("td", { class: "nowrap", text: p.media }),
        el("td", { class: "url" }, countsBadge(p), el("a", { href: p.url, target: "_blank", text: p.url.replace(/^https?:\/\/(www\.)?/, "").slice(0, 44) })),
        el("td", { text: p.summary || p.title }),
        stCell,
        sentiCell,
    );
    rowCells.set(p.key, { st: stCell, senti: sentiCell, tr });
    tb.append(tr);
  }
  updatePostCount();
  const sel = $("#postFilter");
  const cur = sel.value;
  sel.textContent = "";
  sel.add(new Option("전체", ""));
  for (const p of posts) if (comments.some((c) => c.postKey === p.key)) sel.add(new Option(`[${p.media}] ${(p.summary || p.title).slice(0, 40)}`, p.key));
  sel.value = [...sel.options].some((o) => o.value === cur) ? cur : "";
}

// 댓글 수집 예상 시간(초): 채널별 글 하나에 걸리는 시간 (카페는 사람 속도로 천천히) + 댓글 많은 글은 조금 더
function estimateCommentsSec(list) {
  const d = DELAYS[settings?.speed] || DELAYS.normal;
  const avg = (r) => (r[0] + r[1]) / 2000;
  const per = { 동호회: 10 + avg(d.article), 언론: 2 + avg(d.news), 유튜브: 4, "자동차 커뮤니티": 3 + avg(d.community) };
  return list.reduce((t, p) => t + (per[p.channel] || 5) + Math.min(60, (p.ccount || 0) / 40), 0);
}

function updatePostCount() {
  const c = posts.filter((p) => p.checked);
  $("#postCount").textContent = `게시글 ${posts.length}건 · 체크 ${c.length}건 (${CH_ORDER_C.map((ch) => `${ch} ${c.filter((p) => p.channel === ch).length}`).join(" · ")}) · 예상 댓글 약 ${c.reduce((s, p) => s + (p.ccount || 0), 0).toLocaleString()}개${c.length ? ` · ⏱ 예상 소요 시간 ${fmtDur(estimateCommentsSec(c))}` : ""}`;
  $("#start").disabled = running || !c.length;
}

// ---------------------------------------------------------------------------
// 댓글 수집
// ---------------------------------------------------------------------------

// DB 게시물 → 채널 수집기가 쓰는 모양
function cafePost(p) {
  const u = p.url || "";
  const fe = u.match(/cafes\/(\d+)\/articles\/(\d+)/);
  const sm = u.match(/cafe\.naver\.com\/([A-Za-z0-9_-]+)\/(\d+)/);
  const slug = p.src?.cafeSlug || (sm && !/^(f-e|ca-fe)$/.test(sm[1]) ? sm[1] : "");
  const articleId = p.src?.articleId || (fe ? fe[2] : sm ? sm[2] : "");
  const clubId = p.src?.clubId || (fe ? fe[1] : "");
  const cafe = settings.cafes.find((c) => c.slug === slug) || { name: p.media, slug, viaSearch: false };
  return { post: { key: p.key, url: u, title: p.title || "", cafeSlug: slug, clubId, articleId }, cafe };
}

async function collectOne(p, tools) {
  const { nc, cc, yc, mc, delays } = tools;
  if (p.channel === "언론") {
    const ids = newsIds(p.url);
    if (!ids) return { list: [], how: "언론사 사이트 기사" };
    const list = await nc.readComments({ ...ids, url: p.url }, (n) => showWork(`언론 댓글 읽는 중 · ${n}개`, 0, 0));
    // 지금 기사 화면의 댓글 수(현재 댓글)로 다시 (게시물을 모은 뒤 늘어난 만큼)
    const ccount = await nc.commentCount({ ...ids, url: p.url }).catch(() => null);
    await sleep(randomBetween(delays.news));
    return { list, how: "네이버 뉴스 댓글", ccount };
  }
  if (p.channel === "유튜브") {
    const id = p.src?.videoId || parseYoutubeId(p.url) || String(p.key).replace(/^yt:/, "");
    const r = await yc.readComments(id, (n) => showWork(`유튜브 댓글 읽는 중 · ${n}개`, 0, 0));
    return { list: r.comments || [], how: "유튜브 댓글 (최신순)", ccount: r.expected ?? null };
  }
  if (p.channel === "동호회") {
    const { post, cafe } = cafePost(p);
    await cc.wait(delays.article);
    const a = await cc.readArticle(post, cafe);
    return { list: a.comments, how: a.via === "검색" ? "네이버 검색 경유" : "카페 화면", views: a.views, ccount: a.ccount };
  }
  // 자동차 커뮤니티 (뽐뿌는 댓글 목록 전체읽기)
  const a = await mc.readArticle({ key: p.key, url: p.url, siteUrl: p.src?.siteUrl || p.url, title: p.title || "", ccount: p.ccount || 0 });
  await mc.wait(delays.community);
  return { list: a.comments, how: a.how || "", views: a.views, ccount: a.ccount };
}

async function collect() {
  if (running) return;
  settings = await loadSettings();
  setExtraLexicon(settings.lexicon);
  const targets = posts.filter((p) => p.checked && canCollect(p));
  if (!targets.length) return;
  // [필수] 카페 댓글을 모으는데 네이버 로그인이 풀려 있으면 시작하지 않고 경고 · 로그인되면 이어서 시작
  if (targets.some((p) => p.channel === "동호회") && !(await naverLoggedIn())) {
    if (!(await naverLoginGate({}))) return setSummary("네이버 로그인이 안 돼 댓글 수집을 시작하지 않았습니다. 로그인한 뒤 다시 눌러 주세요.", "err");
  }
  const cafeN = targets.filter((p) => p.channel === "동호회").length;
  if (cafeN > 30 && !confirm(`카페 글 ${cafeN}개의 댓글을 읽습니다 (글 하나에 10~20초 · 약 ${Math.ceil((cafeN * 15) / 60)}분).\n네이버 계정 보호를 위해 가능하면 나눠서 수집하세요. 계속할까요?`)) return;
  running = true;
  stopRequested = false;
  markRunning(true);
  $("#start").disabled = true;
  $("#stop").disabled = false;
  $("#log").textContent = "";
  resetSaveButton($("#getXlsx"), "📥 댓글 엑셀 저장하기");
  const isStopped = () => stopRequested;
  const delays = DELAYS[settings.speed] || DELAYS.normal;
  const tools = {
    delays,
    nc: new NewsCollector({ delays, log, isStopped, replies: $("#newsReplies").checked }),
    cc: new CafeCollector({ delays, log, isStopped }),
    yc: new YoutubeCollector({ log, isStopped }),
    mc: new CommunityCollector({ delays, log, isStopped, ai: null }),
  };
  const day = todayKey();
  let total = 0;
  let failed = 0;
  let loginLost = false;
  const planSec = estimateCommentsSec(targets);
  startWorkClock(planSec);
  for (const p of targets) {
    p.live = "wait";
    refreshRow(p);
  }
  log(`댓글 수집 시작: 게시글 ${targets.length}건 · 예상 소요 시간 ${fmtDur(planSec)} (진행하면서 위쪽 막대에 남은 시간이 보입니다)`);
  for (let i = 0; i < targets.length && !stopRequested; i++) {
    const p = targets[i];
    showWork(`댓글 수집 ${i + 1}/${targets.length} · ${p.channel} · ${p.media}`, i, targets.length);
    p.live = "run";
    refreshRow(p);
    try {
      const r = await collectOne(p, tools);
      const list = r.list
        .filter((c) => c && String(c.text || "").trim())
        .map((c) => ({
          text: String(c.text).replace(/\s+/g, " ").trim(),
          writtenAt: c.writtenAt || "",
          date: c.date || null,
          isReply: !!c.isReply,
          author: c.author || "",
          url: p.url,
          channel: p.channel,
          media: p.media,
          car: p.car || CAR_NAME,
          category: ruleCategory(c.text), // 댓글마다 내용으로 구분 (원글과 다른 이야기를 할 수 있음)
          catBy: "rule",
          catOwn: true,
          postTitle: p.title || p.summary || "",
          sentiment: ruleSentiment(c.text),
          by: "rule",
        }));
      // 화면에 댓글 수가 있는데 하나도 못 읽었으면 '댓글 없음'이 아니라 실패 (기존 댓글도 지우지 않음)
      if (!list.length && (r.ccount || 0) > 0) throw new Error(`댓글 ${r.ccount}개가 있는데 읽지 못함 — 다시 수집해 주세요`);
      const res = await replacePostComments(p.key, list, day);
      const st = { at: Date.now(), ok: true, n: res.total, how: r.how || "" };
      // 댓글 수: 이번에 글 화면에서 다시 읽은 수가 있으면 그것으로 (예전에 잘못 읽은 수를 남기지 않게), 없으면 모은 개수와 저장된 수 중 큰 쪽
      const patch = { commentStatus: st, ccount: r.ccount != null ? Math.max(res.total, r.ccount) : Math.max(res.total, p.ccount || 0) };
      if (r.views != null) patch.views = r.views;
      await updatePost(p.key, patch);
      Object.assign(p, patch);
      p.checked = false;
      p.live = null;
      comments = comments.filter((c) => c.postKey !== p.key).concat(await commentsOfPost(p.key));
      refreshRow(p);
      total += res.total;
      log(`· ${p.channel} ${p.media}: 댓글 ${res.total}개 (새 댓글 ${res.added}개${r.how ? ` · ${r.how}` : ""})`);
    } catch (e) {
      if (e instanceof StopError) break;
      failed++;
      const st = { at: Date.now(), ok: false, n: 0, msg: korMsg(e.message).slice(0, 80) };
      await updatePost(p.key, { commentStatus: st });
      p.commentStatus = st;
      p.live = null;
      refreshRow(p);
      log(`✖ ${p.channel} ${p.media} ${p.url}: ${korMsg(e.message)}`, "err");
      if (/로그인|보호조치/.test(e.message)) {
        if (/로그인/.test(e.message)) loginLost = true;
        log("네이버 로그인·보호조치 문제로 카페 댓글 수집을 멈춥니다. 다른 채널은 계속합니다.", "err");
        for (const q of targets.slice(i + 1)) if (q.channel === "동호회") {
          q.checked = false;
          q.live = null;
          refreshRow(q);
        }
        targets.splice(i + 1, targets.length, ...targets.slice(i + 1).filter((q) => q.channel !== "동호회"));
      }
    }
  }
  for (const p of targets) p.live = null; // 중지·건너뜀: 대기 표시 지움
  await refreshDay(day, { keepEmpty: true });
  hideWork();
  running = false;
  markRunning(false);
  $("#stop").disabled = true;
  await loadPosts();
  setSummary(`${stopRequested ? "중지됨 — " : ""}댓글 ${total.toLocaleString()}개를 모아 데일리 DB 에 저장했습니다${failed ? ` · 못 읽은 글 ${failed}건 ('수집 전·0개·실패 글만 선택' → 다시 수집)` : ""}. 성향은 무료 분석으로 채웠습니다.`, failed ? "err" : "ok");
  if (!stopRequested) celebrate(null);
  // 수집 도중 로그인이 풀려 카페 댓글을 멈췄으면 같은 경고 → 로그인되면 못 읽은 카페 글만 다시
  if (loginLost && !stopRequested && !(await naverLoggedIn())) {
    if (await naverLoginGate({ reason: "댓글 수집 도중 네이버 로그인이 풀려 카페 댓글 수집을 멈췄습니다." })) {
      posts.forEach((p) => (p.checked = p.channel === "동호회" && canCollect(p) && (!p.commentStatus || !p.commentStatus.ok)));
      renderPosts();
      setTimeout(() => collect(), 300);
    }
  }
}

// ---------------------------------------------------------------------------
// 댓글 표 · 성향
// ---------------------------------------------------------------------------

function visibleComments() {
  const pk = $("#postFilter").value;
  const sf = $("#sentFilter").value;
  const ch = $("#chSel").value;
  const by = $("#bySel").value;
  const byOk = (c) => !by || (by === "ai" ? c.by === "ai" : by === "edit" ? (c.edited || []).includes("sentiment") : c.by !== "ai" && !(c.edited || []).includes("sentiment"));
  return comments.filter((c) => (!pk || c.postKey === pk) && (!sf || c.sentiment === sf) && (!ch || c.channel === ch) && byOk(c));
}

function renderComments() {
  $("#commentBox").hidden = !comments.length;
  const tb = $("#commentTable tbody");
  tb.textContent = "";
  const list = visibleComments();
  const postOf = new Map(posts.map((p) => [p.key, p]));
  // 모두 보여 줌 (많으면 나눠 그려 화면이 멈추지 않게)
  const frag = document.createDocumentFragment();
  for (const c of list) {
    const sen = el("select", { class: `senti ${SENTI_CLASS[c.sentiment] || "neu"}`, onchange: async (e) => {
      c.sentiment = e.target.value;
      c.edited = [...new Set([...(c.edited || []), "sentiment"])];
      c.by = "edit";
      sen.className = `senti ${SENTI_CLASS[c.sentiment]}`;
      await updateComment(c.key, { sentiment: c.sentiment, edited: c.edited, by: c.by });
      updateCommentCount();
    } });
    for (const v of SENTIMENTS) sen.add(new Option(v, v));
    sen.value = c.sentiment || "중립";
    const cat = categorySelect(c.category || "일반", async (v) => {
      c.category = v;
      c.edited = [...new Set([...(c.edited || []), "category"])];
      await updateComment(c.key, { category: c.category, edited: c.edited, catOwn: true });
    });
    const p = postOf.get(c.postKey);
    frag.append(
      el("tr", {},
        el("td", {}, chChip(c.channel)),
        el("td", { class: "clip", text: c.media, title: c.media }),
        el("td", { class: "clip" }, el("a", { href: c.url, target: "_blank", text: p?.title || p?.summary || c.postTitle || c.url, title: `${p?.title || c.postTitle || ""}${p?.summary ? `\n${p.summary}` : ""}` })),
        el("td", { class: "nowrap hint", text: c.writtenAt || (c.date ? fmtDateTime(c.date) : "") }),
        el("td", {}, c.isReply ? el("span", { class: "hint", text: "↳ " }) : null, c.text, c.by === "ai" ? el("span", { class: "badge ai", text: " AI" }) : null),
        el("td", {}, cat),
        el("td", {}, sen),
      ),
    );
  }
  tb.append(frag);
  $("#visCount").textContent = `표에 ${list.length.toLocaleString()}개`;
  updateCommentCount();
}

function updateCommentCount() {
  const n = comments.length;
  const cnt = (s) => comments.filter((c) => c.sentiment === s).length;
  const txt = SENTIMENTS.map((s) => `${s} ${n ? ((cnt(s) / n) * 100).toFixed(1) : 0}%`).join(" · ");
  $("#commentSummary").textContent = `(댓글 ${n.toLocaleString()}개 · ${txt})`;
  $("#commentCount").textContent = `표에 보이는 댓글 ${visibleComments().length.toLocaleString()}개`;
}

async function reanalyzeRule() {
  settings = await loadSettings();
  setExtraLexicon(settings.lexicon);
  const changed = [];
  for (const c of comments) {
    let ch = false;
    if (!(c.edited || []).includes("sentiment")) {
      const s = ruleSentiment(c.text);
      if (s !== c.sentiment || c.by !== "rule") {
        c.sentiment = s;
        c.by = "rule";
        ch = true;
      }
    }
    if (!(c.edited || []).includes("category")) {
      const k = ruleCategory(c.text);
      if (k !== c.category || c.catBy !== "rule") {
        Object.assign(c, { category: k, catBy: "rule", catOwn: true });
        ch = true;
      }
    }
    if (ch) changed.push(c);
  }
  await putComments(changed);
  renderComments();
  setSummary(`무료 분석으로 다시 정했습니다 (구분·성향 · 바뀐 댓글 ${changed.length}개 · 직접 고친 값은 그대로).`, "ok");
}

async function analyzeAi() {
  settings = await loadSettings();
  if (!settings.apiKey) return setSummary("⚙ 설정의 'Claude AI 판독'에 API 키를 넣어 주세요.", "err");
  let list = visibleComments().filter((c) => !(c.edited || []).includes("sentiment"));
  if (!list.length) return;
  // 이미 AI 로 분석한 댓글은 빼고 (지난번 실패해 무료 분석으로 남은 댓글만 다시 · 비용 아낌)
  const fresh = list.filter((c) => c.by !== "ai");
  if (fresh.length && fresh.length < list.length) {
    if (confirm(`AI 분석이 아직 안 된 댓글 ${fresh.length.toLocaleString()}개만 분석할까요?\n(이미 AI 로 분석한 ${(list.length - fresh.length).toLocaleString()}개는 그대로 둡니다)\n\n[취소]를 누르면 표에 보이는 댓글 ${list.length.toLocaleString()}개를 모두 다시 분석할지 묻습니다.`)) list = fresh;
  } else if (!fresh.length && !confirm(`표에 보이는 댓글 ${list.length.toLocaleString()}개는 모두 이미 AI 로 분석했습니다. 다시 분석할까요?`)) return;
  const items = list.map((c) => ({ ...c, body: c.text, title: "" }));
  const est = aiEstimate(items, settings.model);
  if (!confirm(`표에 보이는 댓글 ${list.length.toLocaleString()}개의 성향을 Claude AI 로 다시 정합니다 (원글 제목 참고).\n예상 비용 ${fmtWon(est)} · 예상 소요 시간 ${fmtDur(Math.ceil(list.length / AI_BATCH / AI_PARALLEL) * 30)} · ${AI_MODELS.find(([id]) => id === settings.model)?.[1] || settings.model}\n\n계속할까요?`)) return;
  running = true;
  stopRequested = false;
  $("#analyzeAi").disabled = true;
  startWorkClock(Math.ceil(items.length / AI_BATCH / AI_PARALLEL) * 30);
  const byKey = new Map(list.map((c) => [c.key, c]));
  const res = await aiAnalyze(items, {
    apiKey: settings.apiKey,
    model: settings.model,
    kind: "comment",
    isStopped: () => stopRequested,
    onProgress: (d, t) => showWork(`AI 댓글 성향 분석 중 (${d}/${t}묶음)`, d, t),
    onResult: (x, r) => {
      const c = byKey.get(x.key);
      c.sentiment = r.sentiment;
      c.by = "ai";
      if (!(c.edited || []).includes("category")) Object.assign(c, { category: r.category, catBy: "ai", catOwn: true });
    },
  });
  await putComments(list);
  hideWork();
  running = false;
  $("#analyzeAi").disabled = false;
  renderComments();
  renderPosts();
  setSummary(res.fatal ? `AI 분석 실패: ${res.fatal} (무료 분석 결과로 둡니다)` : `AI 댓글 성향 분석 완료 · 비용 ${fmtWon(res.usage.won)}${res.failed ? ` · 실패 ${res.failed}개(무료 분석 결과)` : ""}`, res.fatal ? "err" : "ok");
  if (!res.fatal) celebrate(null);
}

async function makeXlsx() {
  const s = await loadSettings();
  await cleanUiComments().catch(() => 0); // 만들기 직전에 댓글이 아닌 화면 버튼 글자 정리
  const name = reportFileName({ ...s, fileName: String(s.fileName || "").replace(/\s*게시글\s*/g, " ").replace(/raw data/i, "").replace(/\s+/g, " ").trim() + " 댓글 raw data" }, new Date());
  const allPostList = await allPosts();
  // 게시글 엑셀처럼 누적 (설정 '엑셀에 담을 범위'가 '이번 보고분만'이면 화면에 보이는 게시글의 댓글만)
  const keys = new Set(allPostList.map((p) => p.key));
  const list = s.xlsxScope === "today" ? comments : (await allComments()).filter((c) => keys.has(c.postKey));
  const bytes = Gv90Xlsx.buildComments({ comments: list, posts: allPostList });
  pendingXlsx = { bytes, name };
  try {
    const where = await saveFile(bytes, name);
    $("#saveInfo").textContent = `✔ 댓글 ${list.length.toLocaleString()}개(${s.xlsxScope === "today" ? "이번 보고분" : "누적"})를 ${where} 바로 저장했습니다.`;
    $("#saveInfo").className = "hint ok";
    markSaved($("#getXlsx"), "✔ 댓글 엑셀 저장 완료!", where);
  } catch (e) {
    $("#saveInfo").textContent = `엑셀은 만들었지만 저장하지 못했습니다 (${e.message}) → '📥 댓글 엑셀 저장하기'를 눌러 주세요`;
    $("#saveInfo").className = "hint err";
    resetSaveButton($("#getXlsx"), "📥 댓글 엑셀 저장하기");
    readyButton($("#getXlsx"), true);
  }
  celebrate($("#getXlsx"));
}

// ---------------------------------------------------------------------------

$("#scope").addEventListener("change", loadPosts);
$("#chFilter").addEventListener("change", loadPosts);
$("#onlyWithComments").addEventListener("change", loadPosts);
$("#selAll").addEventListener("click", () => { posts.forEach((p) => (p.checked = canCollect(p))); renderPosts(); });
$("#selNone").addEventListener("click", () => { posts.forEach((p) => (p.checked = false)); renderPosts(); });
$("#checkAll").addEventListener("change", (e) => { posts.forEach((p) => (p.checked = e.target.checked && canCollect(p))); renderPosts(); });
$("#selRetry").addEventListener("click", () => { posts.forEach((p) => (p.checked = canCollect(p) && (!p.commentStatus || !p.commentStatus.ok || !p.commentStatus.n))); renderPosts(); });
$("#start").addEventListener("click", () => collect().catch((e) => {
  log(`오류: ${e.message}`, "err");
  running = false;
  markRunning(false);
  hideWork();
  $("#start").disabled = false;
  $("#stop").disabled = true;
}));
$("#stop").addEventListener("click", () => {
  stopRequested = true;
  $("#stop").disabled = true;
  setSummary("중지하는 중… (지금 읽는 글까지 저장합니다)");
});
$("#postFilter").addEventListener("change", renderComments);
$("#sentFilter").addEventListener("change", renderComments);
$("#chSel").addEventListener("change", renderComments);
$("#bySel").addEventListener("change", renderComments);
$("#analyzeRule").addEventListener("click", reanalyzeRule);
$("#analyzeAi").addEventListener("click", () => analyzeAi().catch((e) => { running = false; hideWork(); $("#analyzeAi").disabled = false; setSummary(`AI 분석 오류: ${e.message}`, "err"); }));
$("#makeXlsx").addEventListener("click", () => prepareSaveDir().then(makeXlsx));
$("#getXlsx").addEventListener("click", async () => {
  if (!pendingXlsx) return;
  if (!confirmResave($("#getXlsx"))) return;
  const where = await saveFile(pendingXlsx.bytes, pendingXlsx.name);
  $("#saveInfo").textContent = `✔ ${where} 저장했습니다.`;
  markSaved($("#getXlsx"), "✔ 댓글 엑셀 저장 완료!", where);
  Celebrate.done($("#getXlsx"));
});

async function init() {
  settings = await loadSettings();
  setExtraLexicon(settings.lexicon);
  await checkLogin();
  const cleaned = await cleanUiComments().catch(() => 0);
  await loadPosts();
  if (cleaned) setSummary(`✔ 댓글이 아닌 화면 버튼 글자('다음 댓글 확인' 등) ${cleaned}개를 댓글 목록에서 지웠습니다. 댓글 엑셀을 다시 만들면 반영됩니다.`, "ok");
  if (!posts.length) setSummary("데일리 DB 에 게시글이 없습니다. '1 게시물 수집'에서 엑셀 만들기(데일리 DB 저장)를 먼저 하세요.");
}
const commentsInit = init();
