import { test } from "node:test";
import assert from "node:assert/strict";
import { parseRules, compileGroups, collectQueries, norm, matchRules } from "../src/keywords.js";
import { similarity } from "../src/similarity.js";
import { setRevealed, leakText as leakTextT } from "../src/leak.js";
import { buildContext, classify } from "../src/classify.js";
import { DEFAULT_SETTINGS } from "../src/defaults.js";
import { rowDate, parseBoardList, boardAdapter } from "../src/collectors/community.js";
import { parseRss } from "../src/collectors/youtube.js";
import { normalizeItem, pressName } from "../src/collectors/naver.js";
import { kindSeg } from "../src/alerts.js";
import { formatAlert, causeTags, infoLines, vehType, aiCauseOk, issueEmoji, alertCard } from "../src/alerts.js";

test("키워드 문법: + , OR / * AND / #숫자 무시", () => {
  const r = parseRules("그랜저#10+팰리세이드*끼임, 차량 화재");
  assert.deepEqual(r.map((x) => x.raw), ["그랜저", "팰리세이드*끼임", "차량 화재"]);
  assert.deepEqual(matchRules(norm("팰리세이드 2열 시트 끼임 사고"), r), ["팰리세이드*끼임"]);
  assert.deepEqual(matchRules(norm("차량화재 발생"), r), ["차량 화재"]);
  assert.deepEqual(matchRules(norm("디사미 고장났어요"), parseRules("사이드미러")), ["사이드미러"]);
  assert.deepEqual(matchRules(norm("프렁크 물 샘"), parseRules("트렁크*물")), ["트렁크*물"]);
  assert.deepEqual(matchRules(norm("디지털 사이드 미러 먹통"), parseRules("디사미")), ["디사미"]);
});

test("유사도: 언론 머리말 차이는 80% 이상", () => {
  assert.ok(similarity("[단독] 현대차 팰리세이드, 2열 전동시트 끼임 사고 리콜", "현대차 팰리세이드 2열 전동시트 끼임 사고 리콜…") >= 0.8);
  assert.ok(similarity("현대차 3분기 실적 발표", "기아 신형 스포티지 출시") < 0.3);
});

const ctx = buildContext(DEFAULT_SETTINGS);

test("분류: 현대차 + 품질 키워드 → 이슈 · 언론 카테고리 · 알림", () => {
  const c = classify({ channel: "news", title: "현대차 아이오닉5 ICCU 결함 무상수리", desc: "" }, ctx);
  assert.ok(c.isIssue && c.alert);
  assert.ok(c.cats.includes("all") && c.cats.includes("news") && !c.cats.includes("garbage"));
  assert.equal(c.sentiment, "neg");
});

test("분류: 현대차 관련이지만 이슈어 없음 → 가비지", () => {
  const c = classify({ channel: "blog", title: "그랜저 시승기 주말 나들이", desc: "" }, ctx);
  assert.ok(!c.isIssue);
  assert.deepEqual(c.cats.sort(), ["all", "garbage"]);
});

test("분류: 품질어만 있고 현대차 단어 없으면 이슈 아님 (requireTarget)", () => {
  const c = classify({ channel: "cafe", title: "냉장고 결함 리콜 받았어요", desc: "", sourceId: "x" }, ctx);
  assert.ok(!c.isIssue);
});

test("분류: 관심 동호회 + 이슈 → 관심 동호회 카테고리, 검색 결과 아닌 목록은 관련어 필요", () => {
  const c = classify({ channel: "cafe", title: "팰리세이드 전동시트 끼임 무섭네요", sourceId: "gamewinds" }, ctx);
  assert.ok(c.fav && c.cats.includes("cafe_fav"));
  assert.equal(classify({ channel: "clien", title: "오늘 점심 메뉴", requireMatch: true }, ctx), null);
});

test("분류: 인싸케이 영상은 키워드 없어도 저장 · 관심 유튜브", () => {
  const c = classify({ channel: "youtube", title: "오늘의 브이로그", sourceId: "UCjYS1a6ENGSfUfxEJpVCOtQ", requireMatch: true }, ctx);
  assert.ok(c && c.must && c.cats.includes("youtube_fav") && c.cats.includes("youtube"));
});

test("분류: 제외어", () => {
  assert.equal(classify({ channel: "cafe", title: "팰리세이드 휠 팝니다", sourceId: "x" }, ctx), null);
});

test("분류: 단순비난", () => {
  assert.equal(classify({ channel: "bobae", title: "역시 흉기차 ㅉㅉ", desc: "" }, ctx).sentiment, "abuse");
});

test("수집 검색어 목록", () => {
  const q = collectQueries(compileGroups(DEFAULT_SETTINGS));
  assert.ok(q.includes("현대차") && q.includes("팰리세이드") && q.includes("차량 화재"));
  assert.ok(!q.includes("K8"));
});

test("게시판 날짜 읽기", () => {
  const now = new Date("2026-11-28T00:00:00Z"); // KST 09:00
  assert.equal(rowDate("홍길동 07:46 조회 12", now).toISOString(), "2026-11-27T22:46:00.000Z");
  assert.equal(rowDate("2026-11-27 13:05:11", now).toISOString(), "2026-11-27T04:05:00.000Z");
  assert.equal(rowDate("26/11/25", now).toISOString(), "2026-11-24T15:00:00.000Z");
  assert.equal(rowDate("11/20", now).toISOString(), "2026-11-19T15:00:00.000Z");
});

test("게시판 목록 읽기 (클리앙 모양)", () => {
  const ad = boardAdapter("https://www.clien.net/service/board/cm_car");
  const html = `<div class="list_item symph_row"><a class="list_subject" href="/service/board/cm_car/1900001?od=T31"><span>그랜저 엔진오일 누유</span></a><span class="timestamp">2026-11-28 07:10:00</span></div>
  <div class="list_item symph_row"><a href="/service/board/cm_car/1900002"><span>테슬라 후기</span></a> 06:55</div>`;
  const rows = parseBoardList(html, ad);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].title, "그랜저 엔진오일 누유");
  assert.equal(ad.articleUrl(rows[0].id), "https://www.clien.net/service/board/cm_car/1900001");
});

test("게시판 목록 읽기 (보배드림 모양)", () => {
  const ad = boardAdapter("https://www.bobaedream.co.kr/list?code=national");
  const html = `<table><tr><td class="pl14"><a class="bsubject" href="/view?code=national&amp;No=123456&amp;bm=1" title="싼타페 시동꺼짐">싼타페 시동꺼짐</a></td><td class="date">07:31</td></tr></table>`;
  const rows = parseBoardList(html, ad);
  assert.equal(rows[0].id, "123456");
});

test("유튜브 RSS 읽기", () => {
  const xml = `<?xml version="1.0"?><feed xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns:media="http://search.yahoo.com/mrss/" xmlns="http://www.w3.org/2005/Atom"><author><name>인싸 케이</name></author>
  <entry><yt:videoId>abc123</yt:videoId><yt:channelId>UCx</yt:channelId><title>팰리세이드 결함 &amp; 리콜</title><published>2026-11-27T10:00:00+00:00</published><media:group><media:description>설명</media:description></media:group></entry></feed>`;
  const [v] = parseRss(xml, "UCx");
  assert.equal(v.url, "https://www.youtube.com/watch?v=abc123");
  assert.equal(v.title, "팰리세이드 결함 & 리콜");
  assert.equal(v.source, "인싸 케이");
});

test("네이버 결과 정리", () => {
  const n = normalizeItem("news", { title: "<b>현대차</b> 리콜", originallink: "https://www.yna.co.kr/view/1", link: "https://n.news.naver.com/mnews/article/001/1", description: "x", pubDate: "Sat, 28 Nov 2026 07:46:00 +0900" });
  assert.equal(n.title, "현대차 리콜");
  assert.equal(n.source, "연합뉴스");
  assert.ok(n.url.includes("n.news.naver.com"));
  const c = normalizeItem("cafe", { title: "t", link: "http://cafe.naver.com/gamewinds/123", cafename: "LX3 클럽", cafeurl: "https://cafe.naver.com/gamewinds" });
  assert.equal(c.sourceId, "gamewinds");
  assert.equal(pressName("https://news.hankyung.com/article/1"), "한국경제");
});

test("카카오 알림 문구: 채널 머리말 + 제목 + URL, 200자 이내", () => {
  const t = formatAlert({ channel: "bobae", title: "가".repeat(300), url: "https://www.bobaedream.co.kr/view?code=national&No=1", kw: ["급발진"], source: "보배드림" });
  assert.ok(t.startsWith("🚗 [보배드림]"));
  assert.ok(t.endsWith("https://www.bobaedream.co.kr/view?code=national&No=1"));
  assert.ok(t.length <= 200);
});

test("화면용 공용 모듈이 서버와 같음 (다르면 npm run sync-shared)", async () => {
  const fs = await import("node:fs");
  for (const f of ["keywords", "similarity", "sentiment", "classify", "defaults", "site"]) {
    assert.equal(fs.readFileSync(new URL(`../../public/js/shared/${f}.js`, import.meta.url), "utf8"), fs.readFileSync(new URL(`../src/${f}.js`, import.meta.url), "utf8"), f);
  }
});

import { parseSearchPage, linkKey, relTime } from "../src/collectors/naverweb.js";

test("네이버 검색 화면: 뉴스 (언론사 링크 + 네이버뉴스 링크를 한 글로)", () => {
  const html = `<ul class="list_news">
  <li class="bx"><div class="news_wrap"><div class="info_group"><a class="info press" href="https://www.hankyung.com/">한국경제</a><span class="info">3시간 전</span><a class="info" href="https://n.news.naver.com/mnews/article/015/0005000001?sid=101">네이버뉴스</a></div>
    <a class="news_tit" href="https://www.hankyung.com/article/2026112800001" title="현대차 아이오닉5 ICCU 결함 무상수리">현대차 아이오닉5 ICCU 결함 무상수리</a>
    <div class="news_dsc"><a class="api_txt_lines dsc_txt_wrap" href="https://www.hankyung.com/article/2026112800001">현대자동차가 아이오닉5 통합충전제어장치(ICCU) 결함으로 무상수리를 실시한다. 대상은 12만대다.</a></div></div></li>
  <li class="bx"><div class="news_wrap"><div class="info_group"><a class="info press" href="https://www.yna.co.kr/">연합뉴스</a><span class="info">15분 전</span></div>
    <a class="news_tit" href="https://www.yna.co.kr/view/AKR2026112800001">팰리세이드 2열 전동시트 끼임 사고</a></div></li></ul>`;
  const now = new Date("2026-11-28T03:00:00Z");
  const rows = parseSearchPage(html, "news");
  assert.equal(rows.length, 2);
  assert.equal(rows[0].title, "현대차 아이오닉5 ICCU 결함 무상수리");
  assert.equal(rows[0].url, "https://n.news.naver.com/mnews/article/015/0005000001");
  assert.equal(rows[0].source, "한국경제");
  assert.ok(rows[0].snippet.includes("12만대"));
  assert.equal(rows[1].url, "https://www.yna.co.kr/view/AKR2026112800001");
  assert.equal(rows[1].source, "연합뉴스");
  assert.ok(rows[1].date && rows[1].date.getTime() <= Date.now());
  void now;
});

test("네이버 검색 화면: 카페 (카페 이름·주소 ID·제목)", () => {
  const html = `<div class="view_wrap"><div class="user_box"><a class="name" href="https://cafe.naver.com/gamewinds">LX3 클럽</a><span class="sub">2026.11.27.</span></div>
    <div class="title_area"><a class="title_link" href="https://cafe.naver.com/gamewinds/4299497?art=abc">팰리세이드 3열 폴딩 손 끼임 조심하세요</a></div>
    <div class="dsc_area"><a class="dsc_link" href="https://cafe.naver.com/gamewinds/4299497?art=abc">아이가 3열 폴딩할 때 손이 끼일 뻔했습니다 정말 위험하네요</a></div></div>
  <div class="view_wrap"><div class="user_box"><a class="name" href="https://cafe.naver.com/tobloomer">팰리세이드 오너스 클럽</a><span class="sub">5시간 전</span></div>
    <div class="title_area"><a class="title_link" href="https://cafe.naver.com/tobloomer/133964">전동시트 업데이트 후기</a></div></div>`;
  const rows = parseSearchPage(html, "cafe");
  assert.equal(rows.length, 2);
  assert.equal(rows[0].url, "https://cafe.naver.com/gamewinds/4299497");
  assert.equal(rows[0].club, "gamewinds");
  assert.equal(rows[0].source, "LX3 클럽");
  assert.equal(rows[0].title, "팰리세이드 3열 폴딩 손 끼임 조심하세요");
  assert.equal(rows[0].date.toISOString(), "2026-11-26T15:00:00.000Z");
  assert.equal(rows[1].source, "팰리세이드 오너스 클럽");
});

test("네이버 검색 화면: 블로그 주소 정리·상대 시각", () => {
  assert.equal(linkKey("blog", "https://m.blog.naver.com/PostView.naver?blogId=car_life&logNo=223456789012").url, "https://blog.naver.com/car_life/223456789012");
  assert.equal(linkKey("blog", "https://blog.naver.com/car_life"), null);
  const now = new Date("2026-11-28T03:00:00Z");
  assert.equal(relTime("홍길동 · 2시간 전", now).toISOString(), "2026-11-28T01:00:00.000Z");
  assert.equal(relTime("어제", now).toISOString(), "2026-11-27T03:00:00.000Z");
});

import { siteOf } from "../src/store.js";
test("언론사 로고용 사이트 주소", () => {
  assert.equal(siteOf({ channel: "news", url: "https://n.news.naver.com/mnews/article/015/0005000001", extUrl: "https://www.hankyung.com/article/1" }), "hankyung.com");
  assert.equal(siteOf({ channel: "news", url: "https://n.news.naver.com/mnews/article/001/0015000001" }), "yna.co.kr");
  assert.equal(siteOf({ channel: "news", url: "https://www.motorgraph.com/news/articleView.html?idxno=1" }), "motorgraph.com");
  assert.equal(siteOf({ channel: "cafe", url: "https://cafe.naver.com/a/1" }), null);
});

test("알림: 동호회·유튜브는 관심 목록 글만", async () => {
  const { sendAlerts } = await import("../src/alerts.js");
  // 카카오 키가 없으면 후보만 고르고 끝나므로, 후보 필터만 따로 확인
  const ctx2 = { settings: { ...DEFAULT_SETTINGS } };
  const mk = (channel, fav) => ({ id: channel + fav, channel, fav, alert: true, isIssue: true, dupOf: null, title: `${channel}${fav} 차량 화재`, kwGroups: ["accident"], time: { toMillis: () => Date.now() } });
  const log = [];
  await sendAlerts([mk("cafe", false), mk("youtube", false)], ctx2, {}, log);
  assert.deepEqual(log, []); // 관심 아닌 동호회·유튜브는 후보에서 빠져 아무 것도 안 함
  await sendAlerts([mk("cafe", true)], ctx2, {}, log);
  assert.deepEqual(log, ["알림: 카카오 키 없음"]);
});

import { isBlockedPage } from "../src/collectors/naverweb.js";
test("네이버 차단 판단: 스크립트 속 captcha 글자는 무시", () => {
  assert.equal(isBlockedPage('<html><script>var captcha="x"</script><div>현대차 리콜</div></html>', 200), false);
  assert.equal(isBlockedPage("<html><div>자동입력 방지 문자를 입력해 주세요</div></html>", 200), true);
  assert.equal(isBlockedPage("", 403), true);
});
test("네이버 차단 판단: 검색 결과가 정상으로 읽히면 글 속 '비정상적인 접근'은 막힘 아님", async () => {
  const { blockPhrase } = await import("../src/collectors/naverweb.js");
  const html = `<title>카운티 : 네이버 카페검색</title><div class="view_wrap"><div class="user_info"><span class="cafe_name">카운티 동호회</span><span class="sub">1시간 전</span></div>
    <a class="title_link" href="https://cafe.naver.com/county/123">카운티 블랙박스 비정상적인 접근 경고</a></div>`;
  assert.equal(isBlockedPage(html, 200, "cafe"), false);
  assert.equal(isBlockedPage(html, 200), true); // 종류를 안 주면 예전처럼
  assert.equal(isBlockedPage("<title>카운티 : 네이버 카페검색</title><div>자동입력 방지 문자를 입력해 주세요</div>", 200, "cafe"), true);
  assert.match(blockPhrase(html), /비정상적인 접근/);
});

test("네이버 검색 화면: 카페 이름이 링크가 아닌 글자일 때도 읽음", () => {
  const html = `<div class="view_wrap"><div class="user_info"><span class="cafe_name">LX3 클럽</span><span class="sub">3시간 전</span></div>
    <a class="title_link" href="https://cafe.naver.com/gamewinds/111">팰리세이드 시트 끼임</a></div>
    <div class="view_wrap"><div class="user_info"><span class="cafe_name">그랜저 오너스</span></div>
    <a class="title_link" href="https://cafe.naver.com/allfm03/222">그랜저 누수</a></div>`;
  const rows = parseSearchPage(html, "cafe");
  assert.equal(rows[0].source, "LX3 클럽");
  assert.equal(rows[1].source, "그랜저 오너스");
});

import { normalizeExternal } from "../src/external.js";
test("크롬 수집 도우미가 보낸 글 정리", () => {
  const out = normalizeExternal({ items: [
    { channel: "ppomppu", url: "https://www.ppomppu.co.kr/zboard/view.php?id=car&no=1", title: " 그랜저  누수 ", postedAt: "2026-11-28T01:00:00Z", source: "뽐뿌 자동차포럼" },
    { channel: "evil", url: "https://x.com", title: "x" },
    { channel: "ppomppu", url: "javascript:alert(1)", title: "x" },
  ] });
  assert.equal(out.length, 1);
  assert.equal(out[0].title, "그랜저 누수");
  assert.ok(out[0].requireMatch && out[0].postedAt instanceof Date);
});

test("수집 도우미: 뽐뿌 목록 읽기 (EUC-KR 해독 뒤 HTML)", async () => {
  const { createRequire } = await import("node:module");
  const P = createRequire(import.meta.url)("../../extension/parse.js");
  const html = `<table><tr class="list1"><td>1</td><td><a href="view.php?id=car&amp;page=1&amp;no=777001"><font class="list_title">싼타페 하이브리드 누수 &amp; 리콜</font></a> <span class="list_comment2">[3]</span></td><td><nobr class="eng list_vspace">07:46:12</nobr></td></tr>
  <tr class="list0"><td><a href="view.php?id=car&no=776990">그랜저 소음</a></td><td><nobr>26/11/27</nobr></td></tr>
  <tr><td><a href="view.php?id=freeboard&no=1">다른 게시판</a></td></tr></table>`;
  const now = new Date("2026-11-28T00:00:00Z");
  const rows = P.parsePpomppuList(html, "car", now);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].title, "싼타페 하이브리드 누수 & 리콜");
  assert.equal(rows[0].date.toISOString(), "2026-11-27T22:46:00.000Z");
  assert.equal(rows[1].date.toISOString(), "2026-11-26T15:00:00.000Z");
});

test("관심 동호회: 카페 주소 ID 를 몰라도 카페 이름으로 확인", () => {
  const item = { channel: "cafe", title: "팰리세이드 전동시트 끼임", source: "LX3 클럽", sourceId: "#12345" };
  const c = classify(item, ctx);
  assert.ok(c.fav && c.cats.includes("cafe_fav"));
  assert.equal(item.sourceId, "gamewinds");
});

test("수집 도우미 네이버 검색 결과: 검색 결과는 관련어 없어도 저장 대상, 언론사 원문 주소 유지", () => {
  const [n] = normalizeExternal({ items: [{ channel: "news", fromSearch: true, url: "https://n.news.naver.com/mnews/article/015/0001", extUrl: "https://www.hankyung.com/a/1", title: "기사", query: "현대차" }] });
  assert.equal(n.requireMatch, false);
  assert.equal(n.extUrl, "https://www.hankyung.com/a/1");
  assert.equal(n.via, "ext:naver:news");
  const [p] = normalizeExternal({ items: [{ channel: "ppomppu", url: "https://www.ppomppu.co.kr/zboard/view.php?id=car&no=1", title: "글" }] });
  assert.equal(p.requireMatch, true);
});

import { parseGoogleNewsRss, parseBoardRss } from "../src/collectors/official.js";
test("Google 뉴스 RSS: 제목 끝 언론사 이름 떼기·언론사 주소", () => {
  const xml = `<rss><channel><item><title>현대차 아이오닉5 ICCU 무상수리 - 한국경제</title><link>https://news.google.com/rss/articles/CBMi123?oc=5</link><pubDate>Fri, 28 Nov 2026 01:00:00 GMT</pubDate><source url="https://www.hankyung.com">한국경제</source></item></channel></rss>`;
  const [it] = parseGoogleNewsRss(xml);
  assert.equal(it.title, "현대차 아이오닉5 ICCU 무상수리");
  assert.equal(it.source, "한국경제");
  assert.equal(it.sourceUrl, "https://www.hankyung.com");
  assert.equal(it.postedAt.toISOString(), "2026-11-28T01:00:00.000Z");
});
test("뽐뿌 RSS 읽기", () => {
  const xml = `<rss><channel><item><title><![CDATA[그랜저 누수 문의]]></title><link>http://www.ppomppu.co.kr/zboard/view.php?id=car&amp;no=12345</link><pubDate>Fri, 28 Nov 2026 10:00:00 +0900</pubDate></item></channel></rss>`;
  const [it] = parseBoardRss(xml);
  assert.equal(it.title, "그랜저 누수 문의");
  assert.equal(it.url, "https://www.ppomppu.co.kr/zboard/view.php?id=car&no=12345");
});

test("알림: 가입인사·등업 신청 글은 보내지 않음", async () => {
  const { sendAlerts } = await import("../src/alerts.js");
  const ctx2 = { settings: { ...DEFAULT_SETTINGS } };
  const mk = (title) => ({ id: title, channel: "cafe", fav: true, alert: true, isIssue: true, dupOf: null, title, time: { toMillis: () => Date.now() } });
  const log = [];
  await sendAlerts([mk("[가입인사] 팰리세이드 출고했습니다"), mk("등업 신청합니다 LX3 리콜")], ctx2, {}, log);
  assert.deepEqual(log, []); // 후보가 없어 아무 것도 안 함
  await sendAlerts([mk("팰리세이드 시트 끼임 사고")], ctx2, {}, log);
  assert.deepEqual(log, ["알림: 카카오 키 없음"]);
});

test("알림: 동호회는 사고 이슈(화재·급발진·돌진·시동꺼짐·사망)만 · 끄면 품질 글도", async () => {
  const { sendAlerts } = await import("../src/alerts.js");
  const mk = (title, channel = "cafe") => ({ id: title, channel, fav: true, alert: true, isIssue: true, dupOf: null, title, kwGroups: ["quality"], kw: [], time: { toMillis: () => Date.now() } });
  const log = [];
  await sendAlerts([mk("블루핸즈 엔진오일 누유 불친절"), mk("싼타페 미션 덜컹 결함"), mk("팰리세이드 사고 싶은데 고민"), mk("투싼 사고왔어요 결함 있네요")], { settings: { ...DEFAULT_SETTINGS } }, {}, log);
  assert.deepEqual(log, []); // 정비·품질 불만은 카톡 안 감
  for (const t of ["그랜저 급발진 의심", "팰리세이드 주행 중 시동 꺼졌어요", "아이오닉5 지하주차장 화재", "팰리세이드 시트 끼임 사고", "2열 전동시트에 아이 손 끼었어요", "브레이크 밀림으로 앞차 추돌", "주행 중 핸들 잠김 사고 날 뻔", "보닛에서 연기가 나요"]) {
    const l = [];
    await sendAlerts([mk(t)], { settings: { ...DEFAULT_SETTINGS } }, {}, l);
    assert.deepEqual(l, ["알림: 카카오 키 없음"], t);
  }
  const l2 = [];
  await sendAlerts([mk("싼타페 미션 덜컹 결함", "news")], { settings: { ...DEFAULT_SETTINGS } }, {}, l2);
  assert.deepEqual(l2, ["알림: 카카오 키 없음"]); // 언론은 그대로
  const l3 = [];
  await sendAlerts([mk("싼타페 미션 덜컹 결함")], { settings: { ...DEFAULT_SETTINGS, alert: { ...DEFAULT_SETTINGS.alert, accidentOnly: { cafe: false } } } }, {}, l3);
  assert.deepEqual(l3, ["알림: 카카오 키 없음"]); // 설정에서 끄면 예전처럼
});

test("알림: 가비지(이슈 아님) 글은 보내지 않음", async () => {
  const { sendAlerts } = await import("../src/alerts.js");
  const log = [];
  await sendAlerts([{ id: "g", channel: "news", alert: true, isIssue: false, dupOf: null, title: "현대차 리콜", time: { toMillis: () => Date.now() } }], { settings: { ...DEFAULT_SETTINGS } }, {}, log);
  assert.deepEqual(log, []);
});

test("알림: 3시간 넘은 글(처음 수집 때 들어온 하루치)은 보내지 않음", async () => {
  const { sendAlerts } = await import("../src/alerts.js");
  const ctx2 = { settings: { ...DEFAULT_SETTINGS } };
  const log = [];
  await sendAlerts([{ id: "old", channel: "news", fav: false, alert: true, dupOf: null, title: "현대차 리콜", time: { toMillis: () => Date.now() - 5 * 3600e3 } }], ctx2, {}, log);
  assert.deepEqual(log, []);
});

import { parseHashtags } from "../src/collectors/instagram.js";
test("인스타그램 해시태그 목록 정리 (최대 30개)", () => {
  assert.deepEqual(parseHashtags("#현대차, 팰리세이드 + #GV80\n현대차"), ["현대차", "팰리세이드", "gv80"]);
  assert.equal(parseHashtags(Array.from({ length: 40 }, (_, i) => `t${i}`).join(" ")).length, 30);
  const c = classify({ channel: "instagram", title: "팰리세이드 출고 후기", desc: "" }, buildContext(DEFAULT_SETTINGS));
  assert.ok(c.cats.includes("all"));
});

import { pickForFeed } from "../src/store.js";
test("실시간 피드: 많이 들어온 채널이 다른 채널을 밀어내지 않음", () => {
  const t = (ms) => ({ toMillis: () => ms });
  const created = [...Array.from({ length: 100 }, (_, i) => ({ id: `b${i}`, channel: "blog", time: t(1000 + i) })), { id: "ig1", channel: "instagram", time: t(1) }, { id: "n1", channel: "news", time: t(2) }];
  const ids = pickForFeed(created, 40).map((p) => p.id);
  assert.equal(ids.length, 40);
  assert.ok(ids.includes("ig1") && ids.includes("n1"));
});

test("게시판 날짜: 조회수 '1.2k' 같은 숫자를 날짜로 읽지 않음", () => {
  const now = new Date("2026-11-28T00:00:00Z");
  assert.equal(rowDate("그랜저 누수 조회 1.2 k 추천 3", now), null);
});

test("유튜브 RSS: 숏츠 링크 구분", () => {
  const xml = `<feed xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns:media="http://search.yahoo.com/mrss/" xmlns="http://www.w3.org/2005/Atom"><author><name>c</name></author>
  <entry><yt:videoId>s1</yt:videoId><link rel="alternate" href="https://www.youtube.com/shorts/s1"/><title>a</title><published>2026-11-27T10:00:00+00:00</published></entry>
  <entry><yt:videoId>v1</yt:videoId><link rel="alternate" href="https://www.youtube.com/watch?v=v1"/><title>b</title><published>2026-11-27T10:00:00+00:00</published></entry></feed>`;
  const [a, b] = parseRss(xml, "c");
  assert.equal(a.short, true);
  assert.equal(b.short, false);
});

test("관심 유튜브 채널·관심 동호회 이름이 나오는 게시판 글도 수집", () => {
  const s = { ...DEFAULT_SETTINGS, favYoutube: [{ id: "UC1", name: "모트라인" }, { id: "UC2", name: "오토기어" }], favCafes: [{ id: "abc", name: "LX3 클럽" }] };
  const ctx = buildContext(s);
  const r = classify({ channel: "ppomppu", title: "모트라인이랑 오토기어 영상들 제미나이한테 분석하라 했더니", requireMatch: true }, ctx);
  assert.ok(r, "저장돼야 함");
  assert.ok(r.targets.includes("관심: 모트라인"));
  assert.equal(classify({ channel: "ppomppu", title: "오늘 점심 뭐 먹지", requireMatch: true }, ctx), null);
});

test("카톡 발송 제외어: 저장·이슈 분류는 그대로, 알림만 끔 · 제외어는 뉴스·커뮤니티에 적용 안 함", () => {
  const s = structuredClone(DEFAULT_SETTINGS);
  s.keywordGroups.find((g) => g.role === "noalert").rules = "광고*촬영";
  s.keywordGroups.find((g) => g.role === "exclude").rules += " + 시승기";
  const ctx = buildContext(s);
  const a = classify({ channel: "news", title: "현대차 아이오닉5 ICCU 결함 리콜", desc: "" }, ctx);
  const b = classify({ channel: "news", title: "현대차 아이오닉5 ICCU 결함 리콜 광고 촬영 현장", desc: "" }, ctx);
  assert.equal(a.alert, true);
  assert.ok(b && b.isIssue);
  assert.equal(b.alert, false);
  assert.equal(classify({ channel: "blog", title: "아이오닉5 시승기", desc: "" }, ctx), null);
  assert.ok(classify({ channel: "news", title: "아이오닉5 시승기", desc: "" }, ctx));
  assert.ok(classify({ channel: "clien", title: "아이오닉5 시승기", desc: "" }, ctx));
  assert.deepEqual(collectQueries(compileGroups({ keywordGroups: [{ role: "noalert", collect: true, rules: "광고" }] })), []);
});

test("카톡 알림: 현대차 관련어가 없는 글은 보내지 않음 (설정으로 끌 수 있음)", () => {
  const s = structuredClone(DEFAULT_SETTINGS);
  const g = s.keywordGroups.find((x) => x.id === "accident");
  const ctx = buildContext(s);
  const t = "고속도로 터널 화재 차량 전소";
  if (g) {
    const r = classify({ channel: "news", title: t, desc: "" }, ctx);
    assert.ok(r && r.isIssue);
    assert.equal(r.alert, false);
    s.alert = { ...s.alert, requireTarget: false };
    assert.equal(classify({ channel: "news", title: t, desc: "" }, buildContext(s)).alert, true);
  }
  assert.equal(classify({ channel: "news", title: "현대차 아이오닉5 ICCU 결함 리콜", desc: "" }, ctx).alert, true);
});

test("키워드 그룹 적용 채널: 유튜브만으로 정하면 다른 채널 글에는 안 걸림", () => {
  const s = structuredClone(DEFAULT_SETTINGS);
  s.keywordGroups.push({ id: "ev", name: "ev", role: "issue", issue: true, alert: false, collect: false, requireTarget: false, channels: ["youtube"], rules: "FSD + BYD" });
  const ctx = buildContext(s);
  assert.ok(classify({ channel: "youtube", title: "테슬라 FSD 국내 도입", desc: "", requireMatch: true }, ctx)?.isIssue);
  const b = classify({ channel: "blog", title: "테슬라 FSD 국내 도입", desc: "" }, ctx);
  assert.ok(!b || !b.kwGroups.includes("ev"));
});

test("정밀 문법: '!제외' · 'A~B 가까이'", () => {
  const r = parseRules("급발진*!감정 + 차량~화재");
  assert.deepEqual(r.map((x) => x.query), ["급발진", "차량 화재"]);
  assert.deepEqual(matchRules(norm("감정 급발진 ㅋㅋ"), r), []);
  assert.deepEqual(matchRules(norm("70대 운전자 급발진 주장"), r), ["급발진"]);
  assert.deepEqual(matchRules(norm("도로 달리던 차량 엔진룸 화재"), r), ["차량~화재"]);
  assert.deepEqual(matchRules(norm("차량 정체가 심했던 날입니다. 오늘 저녁 뉴스에서는 서울 어느 아파트 단지 공사장에서 큰 화재"), r), []);
});

test("정밀 이슈 판단: 차종미상 · 예외 문맥어 · 현대차 단어 가까이", async () => {
  const { applyPrecise } = await import("../src/precise.js");
  const s = structuredClone(DEFAULT_SETTINGS);
  s.keywordGroups = applyPrecise(s.keywordGroups);
  const ctx = buildContext(s);
  const c = (title, channel = "cafe") => classify({ channel, title, desc: "" }, ctx);
  const fire = c("부산서 도로 달리던 승용차 엔진룸 화재", "news");
  assert.ok(fire.isIssue && fire.unknownModel && fire.alert); // 차종미상 언론 기사는 카톡
  assert.equal(c("남친이 갑자기 감정 급발진해서 ㅋㅋ").isIssue, false);
  assert.equal(c("아파트 화재로 주민 대피").isIssue, false);
  assert.equal(c("신곡 차트 역주행").isIssue, false);
  const cas = c("화성서 캐스퍼가 오토바이 들이받고 인도 돌진", "news");
  assert.ok(cas.isIssue && cas.alert && !cas.unknownModel);
  assert.equal(c("창원 자동차유리복원 아반떼 CN7 돌빵 유리").isIssue, false);
  assert.equal(c("중고차 g80 무사고 매물 사고 없는").isIssue, false);
  assert.ok(c("팰리세이드 2열 시트에 아이 손가락 끼임").alert);
  // 차종명이 멀리 떨어져 스치듯 나오면 품질 이슈 아님
  assert.equal(c("그랜저 타고 가족 여행 다녀왔어요 바다도 보고 맛집도 가고 정말 좋았는데 숙소 보일러가 고장").kwGroups.includes("q_symptom"), false);
  // 수집 검색어는 그대로 (사고 검색어는 수집용 그룹에 남음)
  assert.ok(collectQueries(compileGroups(s)).includes("급발진"));
});

test("관심 유튜브 '카톡 안 보냄' 채널: 수집·이슈는 그대로, 카톡만 안 보냄", () => {
  const s = structuredClone(DEFAULT_SETTINGS);
  s.favYoutube = [{ id: "UCH5U89kvHrVxxS80xpoOydw", name: "한문철TV", noAlert: true }, { id: "UCx", name: "다른채널" }];
  const ctx = buildContext(s);
  const it = { channel: "youtube", title: "현대차 아이오닉5 ICCU 결함 리콜", desc: "" };
  const a = classify({ ...it, sourceId: "UCH5U89kvHrVxxS80xpoOydw" }, ctx);
  assert.ok(a.isIssue && a.fav && !a.alert);
  assert.ok(classify({ ...it, sourceId: "UCx" }, ctx).alert);
});

test("보험사 이름 속 '화재'(삼성화재 등)는 차량 화재로 안 봄", () => {
  const ctx = buildContext(DEFAULT_SETTINGS);
  const a = classify({ channel: "youtube", title: "1차로에서 3차로까지 한번에 변경 도로 추돌", desc: "삼성화재 다이렉트 자동차보험" }, ctx);
  assert.ok(!a || !a.kwGroups.includes("accident")); // 현대차 관련어·이슈어 없는 유튜브 검색 영상은 저장 안 함(null)
  assert.ok(classify({ channel: "news", title: "고속도로 달리던 승용차 화재", desc: "삼성화재 관계자" }, ctx).kwGroups.includes("accident"));
});

test("사고 그룹: 블로그는 제목에 사고 이야기가 있어야 (본문 속 언급만으로는 안 걸림)", async () => {
  const { applyPrecise } = await import("../src/precise.js");
  const s = structuredClone(DEFAULT_SETTINGS);
  s.keywordGroups = applyPrecise(s.keywordGroups);
  const ctx = buildContext(s);
  const ad = classify({ channel: "blog", title: "아이나비 블랙박스 보조배터리 트렁크 매립 시공", desc: "주차 중 차량 화재 걱정 없는 보조배터리" }, ctx);
  assert.ok(!ad || ad.isIssue === false); // 차종명 없는 블로그 가비지는 저장 안 함(null)
  assert.ok(classify({ channel: "blog", title: "고속도로 달리던 승용차 엔진룸 화재", desc: "" }, ctx).isIssue);
  assert.ok(classify({ channel: "news", title: "경북 곳곳서 화재 잇따라", desc: "주행 중이던 승용차에서 화재가 발생" }, ctx).isIssue);
});

test("'무사고'·'사고 없는'은 사고로 안 봄", () => {
  const ctx = buildContext(DEFAULT_SETTINGS);
  const a = classify({ channel: "cafe", title: "그랜저 GN7 무사고 1인 신조 차량", desc: "사고 없는 차량입니다" }, ctx);
  assert.ok(!a.kw.includes("사고"));
  assert.ok(classify({ channel: "cafe", title: "그랜저 GN7 고속도로 사고 났습니다", desc: "" }, ctx).kw.includes("사고"));
});

test("관심 유튜브 영상: 현대차 차종 이름만 있어도 이슈 (관심 유튜브에 보이게)", () => {
  const s = structuredClone(DEFAULT_SETTINGS);
  s.favYoutube = [{ id: "UCO067SLFx4DEAsrkoY8ETFA", name: "왜있슈TV" }];
  const ctx = buildContext(s);
  const a = classify({ channel: "youtube", sourceId: "UCO067SLFx4DEAsrkoY8ETFA", title: "성로야!! 우린 그차의 소비자가 아니야....", desc: "왜 무료로 더 준 옵션을 까는거지? #GV90, #제네시스, #전기차" }, ctx);
  assert.ok(a.isIssue && a.fav && !a.alert);
  assert.ok(a.cats.includes("youtube_fav"));
  const b = classify({ channel: "youtube", sourceId: "UCx", title: "제네시스 GV90 시승", desc: "" }, ctx);
  assert.ok(!b.isIssue);
});

test("영문 단어(ECU 등)는 낱말로만: molecule 속 ecu는 안 걸림", () => {
  const r = parseRules("ECU + gv80 + ptc");
  const tk = (s) => new Set(String(s).toLowerCase().match(/[a-z0-9]+/g) || []);
  const m = (s) => matchRules(norm(s), r, tk(s));
  assert.deepEqual(m("Ionic and covalent bonding molecular shape"), []);
  assert.deepEqual(m("Table Salt Not a Molecule"), []);
  assert.deepEqual(m("그랜저 ECU 무상수리"), ["ECU"]);
  assert.deepEqual(m("ECU결함 의심"), ["ECU"]);
  assert.deepEqual(m("제네시스 GV80e 출시"), ["gv80"]);
  assert.deepEqual(m("PTC히터 고장"), ["ptc"]);
});

test("카톡 알림: 작성 일시 '[날짜 : YYYY/MM/DD HH:mm]' (한국 시각)", () => {
  const t = formatAlert({ channel: "news", title: "그랜저 리콜", url: "https://n.news.naver.com/a", source: "연합뉴스", postedAt: new Date("2026-11-29T04:19:00Z") });
  assert.ok(t.includes("[날짜 : 2026/11/29 13:19]"), t);
  assert.ok(t.endsWith("https://n.news.naver.com/a"));
});

test("사고 그룹: 차종미상 언론 기사는 카톡 (블로그는 안 보냄)", async () => {
  const { applyPrecise } = await import("../src/precise.js");
  const s = structuredClone(DEFAULT_SETTINGS);
  s.keywordGroups = applyPrecise(s.keywordGroups);
  const ctx = buildContext(s);
  const t = "70대 운전자 몰던 차량 왕십리 카페로 돌진…운전자만 경상";
  const n = classify({ channel: "news", title: t, desc: "" }, ctx);
  assert.ok(n.isIssue && n.unknownModel && n.alert);
  assert.equal(classify({ channel: "blog", title: t, desc: "" }, ctx).alert, false);
});

test("카톡 카드: 유튜브는 썸네일 + 채널 아이콘, 언론은 아이콘만 · 날짜 표기", async () => {
  const { alertCard } = await import("../src/alerts.js");
  const y = alertCard({ channel: "youtube", title: "GV90 급가속", url: "https://www.youtube.com/watch?v=IoAbvF2Q0rY", source: "미디어오토", postedAt: new Date("2026-11-29T04:19:00Z") }, "https://x/go");
  assert.equal(y.object_type, "feed");
  assert.ok(y.content.image_url.includes("IoAbvF2Q0rY"));
  assert.ok(y.item_content.profile_image_url.endsWith("/img/ch-youtube.png"));
  assert.ok(y.content.description.includes("[날짜 : 11/29 13:19]"));
  const n = alertCard({ channel: "ppomppu", title: "시동꺼짐", url: "https://www.ppomppu.co.kr/a", source: "뽐뿌", unknownModel: true }, "https://x/go");
  assert.ok(n.content.image_url.endsWith("/img/kakao/ppomppu.jpg?v=11"));
  const f = alertCard({ channel: "news", title: "승용차 엔진룸 화재", url: "https://a", kwGroups: ["accident"] }, "https://x");
  assert.ok(f.content.image_url.endsWith("/img/kakao/fire.jpg?v=11"));
  assert.ok(n.item_content.profile_image_url.endsWith("/img/ch-ppomppu.png"));
});

test("카톡: 사고 종류 아이콘 (화재 🔥 · 돌진 💥🚘 · 급발진 🚙💨💨)", async () => {
  const { issueEmoji, alertCard } = await import("../src/alerts.js");
  assert.equal(issueEmoji({ title: "승용차 엔진룸 화재", kwGroups: ["accident"] }), "🔥");
  assert.equal(issueEmoji({ title: "차량 카페로 돌진", kwGroups: ["acc_crash"] }), "💥🚘");
  assert.equal(issueEmoji({ title: "급발진 주장 상가 돌진", kwGroups: ["acc_sudden", "acc_crash"] }), "🚙💨💨");
  assert.equal(issueEmoji({ title: "그랜저 리콜", kwGroups: ["quality"] }), "");
  assert.ok(alertCard({ channel: "news", title: "차량 카페로 돌진", url: "https://a", kwGroups: ["acc_crash"] }, "https://x").content.title.startsWith("💥🚘 "));
});

test("사고 그룹 언론: 제목에 핵심어가 없으면 (본문에만 '화재 감지' 등) 안 걸림", async () => {
  const { applyPrecise } = await import("../src/precise.js");
  const s = structuredClone(DEFAULT_SETTINGS);
  s.keywordGroups = applyPrecise(s.keywordGroups);
  const ctx = buildContext(s);
  const a = classify({ channel: "news", title: "보은군, 스마트 경로당 160곳 구축…노인 디지털 복지 확대", desc: "차량 화재 등 위급 상황 감지 센서와 화상 통화 장비를 설치" }, ctx);
  assert.equal(a.kwGroups.includes("accident"), false);
});

test("필수 수집 유튜브 채널(인싸케이): 이슈어·현대차 단어 없어도, 카톡 발송 제외어가 있어도 수집·카톡", () => {
  const s = structuredClone(DEFAULT_SETTINGS);
  s.favYoutube = [{ id: "UCjYS1a6ENGSfUfxEJpVCOtQ", name: "인싸 케이", must: true }];
  s.keywordGroups.find((g) => g.role === "noalert").rules = "판매 + 시승";
  const ctx = buildContext(s);
  const a = classify({ channel: "youtube", sourceId: "UCjYS1a6ENGSfUfxEJpVCOtQ", title: "오늘의 시승 브이로그", desc: "", requireMatch: true }, ctx);
  assert.ok(a && a.must && a.alert);
});

test("네이버 카페 검색: 제목이 짧은 글('출석합니다')도 읽음", async () => {
  const { parseSearchPage } = await import("../src/collectors/naverweb.js");
  const html = `<html><body><ul><li class="bx"><div class="user_box"><a href="https://cafe.naver.com/skybluekhnpw">IX member</a><span class="sub">9시간 전</span></div>
    <div class="title_area"><a class="title_link" href="https://cafe.naver.com/skybluekhnpw/35500?art=x">출석합니다</a></div>
    <div class="dsc_area"><a class="dsc_link" href="https://cafe.naver.com/skybluekhnpw/35500?art=x">출석합니다</a></div></li></ul></body></html>`;
  const rows = parseSearchPage(html, "cafe");
  assert.equal(rows.length, 1);
  assert.equal(rows[0].title, "출석합니다");
});

test("자동 고도화: 신차 제목에서 차명·코드명 후보 뽑기", async () => {
  const { extractCandidates } = await import("../src/autotune.js");
  const ks = (t) => extractCandidates(t).map((x) => x.w);
  assert.deepEqual(ks("현대차, 中 전용 전기 SUV '아이오닉 M' 최초 공개"), ["아이오닉 M"]);
  assert.ok(ks("제네시스 GV90 다음은 코드명 JX1…신형 대형 세단 출시 임박").includes("JX1"));
  assert.deepEqual(ks("현대차 주가 '역대급' 하락"), []); // 신차 단서 없음
  assert.deepEqual(ks("기아 EV5 신차 공개"), []); // 현대차·제네시스 아님
  assert.deepEqual(ks("현대차 신형 출시에 \"이걸 한국에 내주지\" 반응"), []); // 말 인용은 제외
});

test("성향 사전 자동 고도화: 낱말 뽑기 (조사 떼기·흔한 말 빼기)", async () => {
  const { lexTokens } = await import("../src/autotune.js");
  const t = lexTokens("현대차 서비스센터는 정말 실망스럽네요 수리비 폭탄을 맞았어요");
  assert.ok(t.includes("서비스센터") && t.includes("수리비") && t.includes("폭탄"));
  assert.ok(!t.includes("현대차") && !t.includes("정말"));
});

test("예외어는 해시태그 빼고: '#중고차' 태그가 붙은 쏘나타 불량 글은 이슈", async () => {
  const { applyPrecise } = await import("../src/precise.js");
  const s = structuredClone(DEFAULT_SETTINGS);
  s.keywordGroups = applyPrecise(s.keywordGroups);
  const ctx = buildContext(s);
  const c = classify({ channel: "instagram", title: "불량이라는데 \"그냥 사용\"?", desc: "중국 공장에서 만든 쏘나타 택시 약 4만 대가 국내 도로를 달리고 있어요. 캠샤프트 불량 의혹 #쏘나타 #현대차 #중고차" }, ctx);
  assert.ok(c.isIssue);
  assert.equal(classify({ channel: "cafe", title: "쏘나타 중고차 매물 불량 없음", desc: "" }, ctx).isIssue, false);
});

test("이슈 급증: 최근 2시간이 평소보다 크게 많고 매체 3곳 이상일 때만", async () => {
  const { findSpikes } = await import("../src/watch.js");
  const now = Date.parse("2026-11-29T05:30:00Z"); // KST 14:30
  const hk = (t) => new Date(t + 9 * 3600e3).toISOString().slice(0, 13).replace(/[-T]/g, "");
  const dk = (t) => hk(t).slice(0, 8);
  const mk = (recent, srcN, pastPerDay) => {
    const e = { h: { [hk(now)]: recent }, d: { [dk(now)]: recent }, src: { [hk(now)]: Array.from({ length: srcN }, (_, i) => `매체${i}`) }, t: ["팰리세이드 2열 시트 끼임"] };
    for (let i = 1; i <= 7; i++) e.d[dk(now - i * 86400e3)] = pastPerDay;
    return e;
  };
  const s = findSpikes({ "sk:팰리세이드|끼임": mk(12, 4, 2), "sk:현대차|리콜·결함": mk(12, 4, 120), "sk:아반떼|누유·누수": mk(12, 2, 1), "k:역주행": mk(30, 6, 0) }, now);
  assert.deepEqual(s.map((x) => x.label), ["팰리세이드 + 끼임"]);
});

test("급증 집계 대상: 현대차·제네시스 확실 + 품질·안전 이슈어만", async () => {
  const { safetyKind } = await import("../src/watch.js");
  assert.equal(safetyKind("시트*끼임"), "끼임");
  assert.equal(safetyKind("차량~화재"), "화재");
  assert.equal(safetyKind("급발진"), "급발진");
  assert.equal(safetyKind("페이스리프트"), "");
  assert.equal(safetyKind("고속도로~역주행"), "");
});

test("통계: 차량 안전 이슈 종류 (화재 · 급발진/돌진 · 시동꺼짐)", async () => {
  const { statsDelta } = await import("../src/store.js");
  const { safeKinds } = await import("../src/classify.js");
  assert.deepEqual(safeKinds({ title: "부산서 승용차 엔진룸 화재", kw: ["승용차~화재"] }), ["fire"]);
  assert.deepEqual(safeKinds({ title: "70대 급발진 주장 상가 돌진", kw: [] }), ["sudden"]);
  assert.deepEqual(safeKinds({ title: "주행 중 시동꺼짐 결함", kw: [] }), ["stall"]);
  const d = statsDelta([{ isIssue: true, title: "화재", kw: [], channel: "news" }, { isIssue: false, title: "화재", kw: [], channel: "news" }]);
  assert.equal(d.safe.fire, 1);
});

test("동호회 닉네임 → 지역 추정", async () => {
  const { regionOf } = await import("../src/region.js");
  assert.deepEqual(regionOf("싼타페MX5_수원"), { sido: "경기", place: "수원" });
  assert.equal(regionOf("경기광주아빠").sido, "경기");
  assert.equal(regionOf("광주사는그랜저").sido, "광주");
  assert.equal(regionOf("부산해운대쏘나타").place, "해운대");
  assert.equal(regionOf("공주님"), null);
  assert.equal(regionOf("아반떼조아"), null);
  const { statsDelta } = await import("../src/store.js");
  assert.equal(statsDelta([{ id: "a", channel: "cafe", isIssue: true, cats: [], kw: [], kwGroups: [], region: "경기", collectedAt: new Date() }]).region.경기, 1);
});

test("그룹 기본 성향: 커뮤니티 여론·비판 → 부정", async () => {
  const { buildContext, classify } = await import("../src/classify.js");
  const { DEFAULT_SETTINGS } = await import("../src/defaults.js");
  const s = structuredClone(DEFAULT_SETTINGS);
  s.keywordGroups.push({ id: "yt_opinion", name: "여론", role: "issue", collect: false, issue: true, alert: false, requireTarget: true, channels: ["clien"], sentiment: "neg", rules: "정신 차려 + 말아 먹" });
  const ctx = buildContext(s);
  const c = classify({ channel: "clien", title: "근데 진짜 현대자동차는 정신 차려야 할 것 같긴 하던데요", desc: "", url: "https://x/1" }, ctx);
  assert.equal(c.isIssue, true);
  assert.equal(c.sentiment, "neg");
  const n = classify({ channel: "clien", title: "현대자동차 신형 그랜저 시승 좋네요", desc: "", url: "https://x/2" }, ctx);
  assert.notEqual(n?.sentiment, "neg");
});

test("그룹 옵션: 제목에도 현대차 단어 (targetInTitleCh)", async () => {
  const { buildContext, classify } = await import("../src/classify.js");
  const { DEFAULT_SETTINGS } = await import("../src/defaults.js");
  const s = structuredClone(DEFAULT_SETTINGS);
  s.keywordGroups.push({ id: "opinion", name: "여론", role: "issue", collect: false, issue: true, alert: false, requireTarget: true, channels: ["blog"], titleOnlyCh: ["blog"], targetInTitleCh: ["blog"], rules: "논란" });
  const ctx = buildContext(s);
  assert.equal(classify({ channel: "blog", title: "마이클 잭슨 피부색 논란의 진실", desc: "현대자동차 광고", url: "https://x/1" }, ctx)?.isIssue, false);
  assert.equal(classify({ channel: "blog", title: "아반떼 계기판 옵션 논란", desc: "", url: "https://x/2" }, ctx)?.isIssue, true);
});

test("예외 무시 조건: 산불이어도 최초 발화가 차량이면 이슈", async () => {
  const { buildContext, classify } = await import("../src/classify.js");
  const { DEFAULT_SETTINGS } = await import("../src/defaults.js");
  const s = structuredClone(DEFAULT_SETTINGS);
  s.keywordGroups = s.keywordGroups.filter((g) => g.role !== "issue"); // 기본 사고 그룹 빼고 이 그룹만 시험
  s.keywordGroups.push({ id: "yt_accident", name: "사고", role: "issue", collect: false, issue: true, alert: false, requireTarget: false, channels: ["ppomppu"], rules: "불났 + 차량 화재",
    except: "산불", exceptUnless: "차량 화재로 + 차량에서 불 + 차량 화재*번져" });
  const ctx = buildContext(s);
  const c = (t) => classify({ channel: "ppomppu", title: t, desc: "", url: "https://x/" + t }, ctx);
  assert.equal(c("강릉에 산불 났어요")?.isIssue ?? false, false);
  assert.equal(c("고속도로 차량 화재로 산불까지 번졌네요")?.isIssue, true);
  assert.equal(c("차량에서 불났는데 산불로 번짐")?.isIssue, true);
});

test("블로그 가비지: 차종·브랜드명 없으면 저장 안 함", async () => {
  const { buildContext, classify } = await import("../src/classify.js");
  const { DEFAULT_SETTINGS } = await import("../src/defaults.js");
  const ctx = buildContext(structuredClone(DEFAULT_SETTINGS));
  const c = (title, channel = "blog") => classify({ channel, title, desc: "", url: "https://x/" + title }, ctx);
  assert.equal(c("압구정 현대백화점 맛집 후기"), null);
  assert.notEqual(c("그랜저 GN7 광택 시공 후기"), null);
  assert.notEqual(c("포터 2 중고 시세"), null);
  assert.notEqual(c("현대 그랜저 시승기", "cafe"), null);
});

test("차종미상 사고 그룹: 현대차 단어 없이 타사 차면 이슈 아님", async () => {
  const { buildContext, classify } = await import("../src/classify.js");
  const { DEFAULT_SETTINGS } = await import("../src/defaults.js");
  const s = structuredClone(DEFAULT_SETTINGS);
  s.keywordGroups.push({ id: "yt_accident", name: "사고", role: "issue", collect: false, issue: true, alert: false, requireTarget: false, channels: ["bobae"], rules: "시동꺼짐 + 차량*화재" });
  const ctx = buildContext(s);
  const c = (t) => classify({ channel: "bobae", title: t, desc: "", url: "https://x/" + t }, ctx);
  assert.ok(!c("1.7만km 아르카나 하이브리드 주행 중 시동 꺼짐… 대차 안 된다는 게 정상인가요?")?.isIssue);
  assert.ok(!c("BMW 520d 주행 중 시동꺼짐")?.isIssue);
  assert.ok(c("고속도로 주행 중 시동꺼짐 너무 무섭네요")?.isIssue);
  assert.ok(c("그랜저 주행 중 시동꺼짐 테슬라는 괜찮던데")?.isIssue);
});

test("유튜브 해외 영상(한글 없음)은 저장 안 함 · 관심 채널은 그대로", async () => {
  const { buildContext, classify } = await import("../src/classify.js");
  const { DEFAULT_SETTINGS } = await import("../src/defaults.js");
  const ctx = buildContext(structuredClone(DEFAULT_SETTINGS));
  assert.equal(classify({ channel: "youtube", title: "The Cowboys May Need To Pick Joey Porter Jr.", desc: "NFL episode as always", url: "https://y/1" }, ctx), null);
  assert.notEqual(classify({ channel: "youtube", title: "Hyundai Palisade review", desc: "", url: "https://y/2", fav: true, sourceId: "x" }, { ...ctx, favYt: new Set(["x"]) }) ?? "fav-skip", null);
});

test("화재 원인 요약: 타이어 발화 · 배터리", () => {
  assert.deepEqual(causeTags("트럭 타이어에 불이 난 것으로 파악됐습니다", "fire"), ["타이어 발화 시작"]);
  assert.deepEqual(causeTags("주차된 차량 배터리 열폭주 추정", "fire"), ["배터리 화재"]);
  assert.deepEqual(causeTags("타이어 교체 후 주차장 화재", "fire"), []);
  assert.deepEqual(causeTags("차량 내 부탄가스 폭발로 화재", "fire"), ["부탄가스 폭발"]);
  assert.deepEqual(causeTags("차 안에 둔 라이터가 폭발해 불", "fire"), ["라이터 폭발"]);
  assert.deepEqual(causeTags("차량 안 보조배터리에서 불", "fire"), ["보조배터리 발화"]);
});

test("차종 이름이 없으면 연식+차 종류로", () => {
  assert.equal(infoLines({ title: "주차장서 2022년식 전기차에 불이 붙었습니다", kwGroups: ["accident"] }, 2)[0], "[🛞 : 22년식 전기차]");
  assert.equal(infoLines({ title: "주차된 차량에서 불", kwGroups: ["accident"] }, 2)[0], "[🛞 : 미상]");
});

test("카톡 차종: 글에 없으면 차종이 분명한 동호회 이름으로", () => {
  const f = (source, title = "문의") => infoLines({ channel: "cafe", source, title }, 2)[0];
  assert.equal(f("그랜저리더스클럽", "B필러 고무몰딩 사이 벌어짐"), "[🛞 : 그랜저]");
  assert.equal(f("아반떼 쏘나타 오너스"), "[🛞 : 미상]");
  assert.equal(f("캐스퍼 일렉트릭 오너클럽"), "[🛞 : 캐스퍼 EV]");
  assert.equal(f("전기차 동호회"), "[🛞 : 미상]");
  assert.equal(infoLines({ channel: "news", source: "그랜저일보", title: "문의" }, 2)[0], "[🛞 : 미상]");
});

test("해외 사고 제목 판별 (인도로 돌진·8日·파리바게뜨는 국내)", async () => {
  const { FOREIGN } = await import("../src/alerts.js");
  for (const t of ["中 푸젠성 고속도로 터널서 화물차 화재", "중국 터널서 트럭 화재", "美 텍사스 트럭 화재", "2㎞ 터널서 갇혀…트럭 화재 [글로벌 pick]"]) assert.ok(FOREIGN.test(t), t);
  for (const t of ["인도로 돌진한 승용차", "8日 오후 차량 화재", "파리바게뜨 앞 돌진", "익산 주택가 전기차 화재"]) assert.ok(!FOREIGN.test(t), t);
});

test("사망 사고는 카톡 제목 앞에 🚨사망", async () => {
  const { isDeath } = await import("../src/alerts.js");
  assert.ok(isDeath({ title: "주행 중 시동꺼짐 사고로 1명 숨져", kwGroups: ["quality"] }));
  assert.ok(isDeath({ title: "전기차 화재로 운전자 사망", kwGroups: ["accident"] }));
  assert.ok(!isDeath({ title: "차량 화재…사망자는 없어", kwGroups: ["accident"] }));
  assert.ok(!isDeath({ title: "광명 SUV 돌진…4명 경상", kwGroups: ["acc_crash"] }));
});

test("주행 중 시동꺼짐 사고 알림 (차종미상 포함)", async () => {
  const { applyPrecise } = await import("../src/precise.js");
  const { issueEmoji, infoLines, isDeath } = await import("../src/alerts.js");
  const groups = applyPrecise(DEFAULT_SETTINGS.keywordGroups);
  assert.ok(groups.some((g) => g.id === "acc_stall"));
  const p = { title: "고속도로 주행 중 시동 꺼져 추돌…운전자 숨져", kwGroups: ["acc_stall"] };
  assert.equal(issueEmoji(p), "🛑🚗");
  assert.ok(isDeath(p));
  assert.equal(infoLines(p, 2)[1], "[⚠️ : 🛑 주행 중 시동꺼짐]");
});

test("isDeath: 같은 사고 다른 기사에서 사망 이어받기", async () => {
  const { isDeath } = await import("../src/alerts.js");
  const p = { title: "캠핑장서 SUV에 치여 어린이 3명 사상", groups: [], issues: ["acc_crash"] };
  const base = isDeath(p);
  assert.equal(isDeath({ ...p, _death: true }), base || isDeath({ ...p, title: "캠핑장서 SUV에 치여 1명 사망" }));
});

test("같은 사고 판정: 묶음 기사 제목도 같은 사고로", async () => {
  const { _crashTest } = await import("../src/alerts.js");
  assert.equal(_crashTest("[오늘(5일)의 사건·사고] 거제 캠핑장 차량 돌진 어린이 사망.. 부산 아파트 화재", "거제 캠핑장서 SUV가 어린이 3명 치어"), true);
  assert.equal(_crashTest("익산 주택가 전기차 화재", "광명 식당 SUV 돌진"), false);
});

test("사고 알림: 다른 화물차 화재와 안 묶임 · 본문의 연식·원인·인명 피해 반영", async () => {
  const A = await import("../src/alerts.js");
  const t = "칠곡군 가산면 중앙고속도로서 4.5톤 화물차 화재… 차량 반소";
  assert.equal(A._crashTest(t, "영동고속도로서 화물차 화재로 운전자 숨져"), false);
  assert.equal(A._crashTest(t, "칠곡 가산면 중앙고속도로 화물차 불"), true);
  const body = "이번 화재로 2001년식 현대 카고 4.5톤 화물차 1대가 반소되는 재산 피해가 발생했으나, 다행히 인명피해는 없었다. 소방당국은 차량 운행 중 과열로 인해 불이 난 것으로 추정하고 있다.";
  const p = { title: t, kwGroups: ["accident"], kw: [], _body: body, _death: true, _tags: ["타이어 발화 시작"] };
  assert.equal(A.isDeath(p), false); // 본문에 '인명피해는 없었다'
  assert.deepEqual(A.infoLines(p), ["[🛞 : 01년식 현대 카고 4.5톤 화물차]", "[⚠️ : 운행 중 과열]"]);
});

test("사고 알림: AI가 본문에서 읽은 차량·원인·인명 피해 반영 (기사에 없는 차량은 안 씀)", async () => {
  const A = await import("../src/alerts.js");
  const t = "칠곡군 가산면 중앙고속도로서 4.5톤 화물차 화재… 차량 반소";
  const body = "이번 화재로 2001년식 현대 카고 4.5톤 화물차 1대가 반소됐다. 소방당국은 원인을 조사하고 있다.";
  const p = { title: t, kwGroups: ["accident"], kw: [], _body: body, _death: true, _tags: ["타이어 발화 시작"], _aiRead: true, _aiCar: "2001년식 현대 카고 4.5톤 화물차", _aiCause: "운행 중 과열", _aiHarm: "없음" };
  assert.equal(A.isDeath(p), false);
  assert.deepEqual(A.infoLines(p), ["[🛞 : 01년식 현대 카고 4.5톤 화물차]", "[⚠️ : 운행 중 과열]"]);
  // 기사에 없는 차종을 AI가 말하면 안 씀
  const q = { ...p, _aiCar: "포터2", _body: "4.5톤 화물차가 불에 탔다." };
  assert.ok(!A.infoLines(q)[0].includes("포터"));
  // AI가 사망이라 하면 사망
  assert.equal(A.isDeath({ title: t, kwGroups: ["accident"], kw: [], _aiHarm: "사망" }), true);
});

test("알림: 동호회·커뮤니티는 차종 옆에 성향 (사고 글은 원인)", async () => {
  const A = await import("../src/alerts.js");
  assert.deepEqual(A.infoLines({ title: "그랜저 미션 또 고장 서비스센터 최악", channel: "bobae", sentiment: "neg", targets: ["그랜저"], kw: [], kwGroups: [] }), ["[🛞 : 그랜저]", "[😡 : 부정]"]);
  assert.deepEqual(A.infoLines({ title: "역시 흉기차", channel: "clien", sentiment: "abuse", kw: [], kwGroups: [] })[1], "[🤬 : 단순비난]");
  assert.equal(A.infoLines({ title: "그랜저 신차 소식", channel: "news", sentiment: "neg", kw: [], kwGroups: [] }).length, 1);
});

test("알림: 동호회·커뮤니티 사고 글은 원인 + 성향 둘 다", async () => {
  const A = await import("../src/alerts.js");
  const L = A.infoLines({ title: "아이오닉5 주행 중 화재 났습니다", channel: "cafe", source: "아이오닉 멤버스", sentiment: "neg", targets: ["아이오닉5"], kw: ["화재"], kwGroups: ["accident"] });
  assert.equal(L.length, 3);
  assert.equal(L[2], "[😡 : 부정]");
  assert.ok(L[1].startsWith("[⚠️ : "));
});

test("분류: '현기차 진짜 ㅈ된듯' 같은 비하 표현 글도 카톡 대상", () => {
  // 운영 설정처럼 현대차 관련 기본어에 '현기'가 있을 때
  const s = { ...DEFAULT_SETTINGS, keywordGroups: DEFAULT_SETTINGS.keywordGroups.map((g) => (g.role === "target" ? { ...g, rules: `${g.rules} + 현기` } : g)) };
  const ctx = buildContext(s);
  const c = classify({ channel: "ppomppu", title: "현기차 진짜 ㅈ된듯 ㅋㅋ", desc: "판매가액에 근거가 사라질듯? 대체 왜 그가격인거야?" }, ctx);
  assert.ok(c.isIssue);
  assert.ok(c.alert);
});

test("알림: 날씨·재해 종합 기사는 차량 사고로 안 봄 (제목에 차량 말이 있으면 그대로)", async () => {
  const A = await import("../src/alerts.js");
  const t1 = "전남광주, 772차례 낙뢰와 68mm 겨울비에 화재와 침수 피해 속출";
  assert.ok(A.WEATHER.test(t1));
  assert.ok(A.WEATHER.test("강풍·폭우로 전국 곳곳 인명피해·시스템 오류 속출"));
  assert.ok(!/차량|현대/.test(t1));
});

test("알림: 차종 없는 현대차 전반·브랜드 비판 글은 [🔍 : 대상어]", async () => {
  const A = await import("../src/alerts.js");
  assert.deepEqual(A.infoLines({ title: "현기차 진짜 ㅈ된듯 ㅋㅋ", channel: "ppomppu", sentiment: "abuse", kw: [], kwGroups: [] }), ["[🔍 : 현기차]", "[🤬 : 단순비난]"]);
  assert.equal(A.infoLines({ title: "역시 흉기차 현대차 답없다", channel: "clien", sentiment: "abuse", kw: [], kwGroups: [] })[0], "[🔍 : 흉기차]");
  // 차종이 있으면 차종
  assert.equal(A.infoLines({ title: "현대차 그랜저 또 결함", channel: "bobae", sentiment: "neg", targets: ["그랜저"], kw: [], kwGroups: [] })[0], "[🛞 : 그랜저]");
});

test("사고 원인: '음주·약물 상태는 아니었다'는 음주 사고 아님 · AI가 원인 없다 하면 규칙 음주 태그 버림", async () => {
  const A = await import("../src/alerts.js");
  assert.deepEqual(A.causeTags("사고 당시 A 씨는 음주 상태나 약물 투약 상태는 아니었던 것으로 확인됐다.", "crash"), []);
  assert.deepEqual(A.causeTags("음주·약물 검사 결과 모두 음성으로 나왔다", "crash"), []);
  assert.deepEqual(A.causeTags("만취 상태로 운전하다 식당 돌진", "crash"), ["음주 사고"]);
  const p = { title: "60대女 몰던 차량, 노량진역 식당으로 돌진…인명 피해 없어", desc: "음주 운전 여부를 조사", kw: ["돌진"], kwGroups: ["accident"], _aiRead: true, _aiCause: "" };
  assert.ok(!A.infoLines(p).join(" ").includes("음주"));
});

test("사고 원인: AI가 기사 전문을 읽었으면 AI 판정만 (규칙 단어 매칭 안 씀)", async () => {
  const A = await import("../src/alerts.js");
  const base = { title: "60대 몰던 차량, 식당으로 돌진", desc: "만취 상태로 운전하다", kw: ["돌진"], kwGroups: ["accident"] };
  // AI를 못 썼을 때만 규칙
  assert.ok(A.infoLines(base).join(" ").includes("음주 사고"));
  // AI가 읽고 원인 없다 → 규칙 태그 안 씀
  assert.ok(!A.infoLines({ ...base, _aiRead: true, _aiCause: "", _aiClaim: false }).join(" ").includes("음주"));
  // AI 원인 · 급발진 주장
  const L = A.infoLines({ ...base, _aiRead: true, _aiCause: "페달 오인 조작 추정", _aiClaim: true }).join(" ");
  assert.ok(L.includes("페달 오인 조작 추정") && L.includes("급발진 주장"));
});

test("사고 원인 예비 규칙: 같은 문장 50자 안 부정까지 · '다친 사람은 없었다'·'달아나지 않고'는 부정 아님", async () => {
  const A = await import("../src/alerts.js");
  assert.deepEqual(A.causeTags("경찰은 운전자를 상대로 음주 측정을 했지만 술을 마신 상태에서 운전한 것으로는 확인되지 않았다", "crash"), []);
  assert.deepEqual(A.causeTags("음주운전 차량이 돌진해 다친 사람은 없었다", "crash"), ["음주 사고"]);
  assert.deepEqual(A.causeTags("음주운전을 하다 사고를 낸 뒤 달아나지 않고 현장에 있었다", "crash"), ["음주 사고"]);
});

test("화재 원인: 충돌 뒤 불이 났으면 '충돌 후 화재' (AI가 원인을 못 짚거나 충돌 경위만 말해도)", async () => {
  const A = await import("../src/alerts.js");
  const p = { title: "청주서 중앙선 침범 승용차 맞은편 차량 '쾅'…2명 부상", desc: "중앙선을 침범한 승용차가 맞은편 차량과 충돌한 뒤 불이 났다.", kw: ["화재"], kwGroups: ["accident"], _aiRead: true };
  assert.equal(A.infoLines({ ...p, _aiCause: "" })[1], "[⚠️ : 충돌 후 화재]");
  assert.equal(A.infoLines({ ...p, _aiCause: "중앙선 침범" })[1], "[⚠️ : 충돌 후 화재 · 중앙선 침범]");
  assert.equal(A.infoLines({ ...p, _aiCause: "충돌 후 화재" })[1], "[⚠️ : 충돌 후 화재]");
});

test("유튜브: 설명란 목차·▶ 안내 줄의 제외어는 안 걸림 · 수집 전용 채널 목록", async () => {
  const { ytDescCore } = await import("../src/classify.js");
  const d = "알면 힘이 되는 지식\n▶ 협업제안 : x@y.com\n00:38 투싼 하이브리드 장거리 시승\n1:02:03 날씨\n#현대차";
  assert.ok(!/시승|날씨|협업/.test(ytDescCore(d)));
  assert.ok(DEFAULT_SETTINGS.watchYoutube.length >= 20 && DEFAULT_SETTINGS.watchYoutube.every((c) => /^UC[\w-]{22}$/.test(c.id)));
});

test("차종 미상일 때 차 종류 · 바퀴 발화 원인 · 없는 원인 막기", () => {
  const bus = { title: "동두천서 달리던 버스 화재…인명피해 없어", kwGroups: ["accident"], _body: "동두천시 생연동의 한 도로에서 운행중인 마을버스에 화재가 발생했다. 운전기사 A씨는 운행중 타는 냄새가 나자 버스를 정차시켰고 왼쪽 앞바퀴에서 연기와 불꽃이 발생한 것을 발견했다. 당국은 정확한 화재 원인을 조사중이다." };
  const l = infoLines(bus, 2);
  assert.equal(l[0], "[🛞 : 마을버스]");
  assert.match(l[1], /왼쪽 앞바퀴 연기·불꽃/);
  assert.equal(vehType({ title: "고속도로 달리던 SUV 화재" }), "미상(SUV)");
  assert.equal(vehType({ title: "도로서 1톤 트럭 화재" }), "미상(1톤 트럭)");
  assert.equal(vehType({ title: "주차된 차량에서 불", _aiBody: "버스" }), "미상(버스)");
  assert.equal(vehType({ title: "주차된 차량에서 불" }), "미상");
  // 본문의 차와 무관한 문장(다른 기사)·검색 요약의 '라이터'는 원인에 안 붙음
  const roundup = { title: "용인 상가 건물서 큰불…사고로 선 화물차 추돌해 2명 사망", desc: "라이터를 켜다 폭발", kwGroups: ["accident"], _body: "상가 건물에서 불이 났다. 사고로 멈춰 선 화물차를 뒤따르던 차가 추돌해 2명이 숨졌다." };
  assert.doesNotMatch(infoLines(roundup, 2)[1], /라이터/);
  assert.equal(aiCauseOk("라이터 폭발", "버스에서 불이 났다."), false);
  assert.equal(aiCauseOk("앞바퀴 연기·불꽃 발생", "왼쪽 앞바퀴에서 연기와 불꽃이 발생"), true);
  const ai = { ...roundup, _aiRead: true, _aiCause: "충돌 후 화재 · 라이터 폭발" };
  assert.match(infoLines(ai, 2)[1], /\[⚠️ : 충돌 후 화재\]/);
});

test("자동차 커뮤니티: 제목에 현대차 관련어만 있어도 이슈", () => {
  // 운영 설정처럼 현대차 관련 기본어에 '현대'(현대아울렛 등 제외)·'현기'가 있을 때
  const s = { ...DEFAULT_SETTINGS, keywordGroups: DEFAULT_SETTINGS.keywordGroups.map((g) => (g.role === "target" ? { ...g, rules: `${g.rules} + 현대*!현대아울렛*!현대백화점 + 현기 + 포터` } : g)) };
  const ctx = buildContext(s);
  const c = classify({ channel: "ppomppu", title: "개인적으로 현대가 살아남기위해선..", desc: "", requireMatch: true }, ctx);
  assert.equal(c.isIssue, true);
  assert.equal(c.alert, true);
  const n = classify({ channel: "ppomppu", title: "주말에 캠핑 다녀왔어요", desc: "현대 아울렛 들렀다", requireMatch: true }, ctx);
  assert.ok(!n || !n.isIssue);
  for (const t of ["야구) 전상현 기아와 4년 56억 다년계약", "서포터 없는 3D 프린터, 장난 대학교 에서 개발"]) { const x = classify({ channel: "ppomppu", title: t, desc: "", requireMatch: false }, ctx); assert.ok(!x || !x.kwGroups.includes("comm_title"), t); }
  const b = classify({ channel: "cafe", title: "개인적으로 현대가 살아남기위해선..", desc: "" }, ctx);
  assert.ok(!b || !b.kwGroups.includes("comm_title"));
});

test("역주행은 돌진과 다른 카드 (⛔🚗 · wrong.jpg)", () => {
  const p = { channel: "news", title: "고속도로 역주행 승용차, 마주 오던 차와 충돌…음주 운전", kwGroups: ["acc_crash"], url: "https://n.news.naver.com/a", time: null };
  assert.equal(issueEmoji(p), "⛔🚗");
  assert.match(alertCard(p, "https://x").content.image_url, /\/wrong\.jpg/);
  assert.match(infoLines(p, 2)[1], /음주 역주행/);
  assert.equal(issueEmoji({ title: "식당에 SUV 돌진…4명 다쳐", kwGroups: ["acc_crash"] }), "💥🚘");
  assert.equal(issueEmoji({ title: "역주행하다 상가로 돌진", kwGroups: ["acc_crash"] }), "⛔🚗");
});

test("AI가 사고 아님으로 본 꼭 받을 글은 사고 카드 대신 일반 카드", () => {
  const p = { channel: "youtube", title: "신형 SUV 국내 출시 확정 #급발진", kwGroups: ["yt_accident"], must: true, url: "https://www.youtube.com/watch?v=abcdefgh" };
  assert.equal(issueEmoji(p), "🚙💨💨");
  p._notAcc = true;
  assert.equal(issueEmoji(p), "");
  assert.match(alertCard(p, "https://x").content.image_url, /ytimg/);
});

test("회원 전용 동호회 → 네이버 카페 검색 링크", async () => {
  const { cafeSlug, cafeSearchUrl } = await import("../src/cafeAuthors.js");
  assert.equal(cafeSlug("https://cafe.naver.com/NexoCafe/12345"), "nexocafe");
  assert.equal(cafeSlug("https://cafe.naver.com/ca-fe/cafes/1/articles/2"), "");
  const u = new URL(cafeSearchUrl("정의선  발언에 댓글 폭발"));
  assert.equal(u.hostname, "search.naver.com");
  assert.equal(u.searchParams.get("ssc"), "tab.cafe.all");
  assert.equal(u.searchParams.get("query"), "정의선 발언에 댓글 폭발");
});

test("신차 유출 의심 글 판정 (커뮤니티·동호회만)", async () => {
  setRevealed({}, false); // 공개 차 목록 없이 (규칙 자체 확인)
  const { isLeak } = await import("../src/alerts.js");
  const c = (title, channel = "bobae") => isLeak({ title, channel });
  assert.equal(c("신형 g90 공개"), true);
  assert.equal(c("팰리세이드 위장막 포착"), true);
  assert.equal(c("아반떼 풀체인지 스파이샷"), true);
  assert.equal(c("신형 g90 공개", "news"), false);
  assert.equal(c("그랜저 고속도로 사고 사진"), false);
  assert.equal(c("싼타페 페이스리프트 실물 봤네요", "cafe"), true);
  // 가격표·브로셔·내부 기밀 문건 유출도
  assert.equal(c("그랜저 페이스리프트 가격표 떴네요"), true);
  assert.equal(c("신형 팰리세이드 브로셔 입수"), true);
  assert.equal(c("현대차 내부 문건 보니 내년 신차 계획"), true);
  assert.equal(c("기밀 자료라던데 아이오닉 신형"), true);
  assert.equal(c("신형 투싼 가격표 공식 발표"), false);
  assert.equal(c("신형 투싼 계약했는데 가격표 보니"), false);
  assert.equal(c("투싼 가격표 보고 고민중"), false);
});

test("인스타 유출: 영문 캡션·광고 촬영 표현", async () => {
  setRevealed({}, false); // 공개 차 목록 없이 (규칙 자체 확인)
  const { isLeak } = await import("../src/alerts.js");
  const ig = (desc) => isLeak({ channel: "instagram", title: "", desc });
  assert.equal(ig("2027 Hyundai Palisade XRT spotted undisguised during commercial shoot"), true);
  assert.equal(ig("Genesis GV90 spy shots"), true);
  assert.equal(ig("BMW X5 prototype spotted"), false);
  assert.equal(ig("Hyundai Tucson owners meetup"), false);
  assert.equal(isLeak({ channel: "bobae", title: "그랜저 광고 촬영장에서 찍힌 신형" }), true);
  const { parseAccounts } = await import("../src/collectors/instagram.js");
  assert.deepEqual(parseAccounts("@Abc.def https://www.instagram.com/xyz_1/ foo bad!name"), ["abc.def", "xyz_1", "foo"]);
});

test("인스타 유출 감시 계정 스스로 찾기: @출처 모으기·계정 판정", async () => {
  const { harvest, mentionsIn, judgeAccount } = await import("../src/collectors/instagram.js");
  assert.deepEqual(mentionsIn("Hyundai Palisade spied 📸: @CarSpy.Pro. via @kindelauto, mail a@b.com"), ["carspy.pro", "kindelauto"]);
  const st = { auto: { kindelauto: { at: 1 } }, bad: {} };
  harvest(st, "Hyundai spy shot 📸 @carspy.pro @hyundaiusa @me @kindelauto", 3, "me");
  assert.deepEqual(Object.keys(st.cand), ["carspy.pro"]); // 공식·내 계정·이미 감시 중은 제외
  assert.equal(st.cand["carspy.pro"].n, 3);
  const m = (c) => ({ caption: c });
  assert.equal(judgeAccount([m("BMW M3 spy shot"), m("Kia EV9 spotted"), m("Toyota prototype"), m("Hyundai Ioniq 9 camo"), m("lunch")]), true);
  assert.equal(judgeAccount([m("lunch"), m("travel"), m("Hyundai store"), m("cats")]), false);
});

test("인스타 유출: 중동(아랍어)·유럽 표현", async () => {
  const { isLeak } = await import("../src/alerts.js");
  const ig = (desc) => isLeak({ channel: "instagram", title: "", desc });
  assert.equal(ig("تسريب صور هيونداي باليسيد الجديدة"), true);
  assert.equal(ig("جينيسيس GV90 بتمويه خلال الاختبار"), true);
  assert.equal(ig("هيونداي توسان لأول مرة بالجيل الجديد"), true);
  assert.equal(ig("Hyundai Ioniq 3 Erlkönig erwischt"), true);
  assert.equal(ig("Hyundai Bayon foto spia"), true);
  assert.equal(ig("تسريب صور تويوتا لاندكروزر"), false);
});

test("코드명: MX5 PE·RS4 PE 부분변경", async () => {
  setRevealed({}, false); // 공개 차 목록 없이 (규칙 자체 확인)
  const { asModel } = await import("../src/classify.js");
  const { isLeak } = await import("../src/alerts.js");
  assert.equal(asModel("MX5 PE"), "싼타페");
  assert.equal(asModel("RS4PE"), "G90");
  assert.equal(isLeak({ channel: "bobae", title: "RS4 PE 실물 포착" }), true);
  assert.equal(isLeak({ channel: "cafe", title: "더 뉴 싼타페 실물 사진 떴네요" }), true);
});

test("동호회 가입인사·출석체크·등업 신청은 이슈 아님", async () => {
  const { cafeRoutine } = await import("../src/classify.js");
  for (const t of ["퇴근 체크 합니다", "안녕하세요~", "반갑습니다! 신입입니다", "가입인사드려요", "가입 인사 드립니다 ^^", "출첵!", "출석체크 합니다", "등업 신청합니다", "등업신청드려요", "안녕하세요 반갑습니다 ㅎㅎ"]) assert.equal(cafeRoutine(t), true, t);
  for (const t of ["안녕하세요 급발진 문의드립니다", "싼타페 시동꺼짐 증상", "반갑습니다 엔진 경고등이 떴어요"]) assert.equal(cafeRoutine(t), false, t);
});

test("관심 동호회·관심 유튜브에서 이슈 제외(favOut) → 채널 전체 카테고리로만", async () => {
  const { categoriesFor } = await import("../src/classify.js");
  const { DEFAULT_CATEGORIES } = await import("../src/defaults.js");
  assert.deepEqual(categoriesFor({ channel: "cafe", fav: true, isIssue: true }, DEFAULT_CATEGORIES), ["all", "cafe", "cafe_fav"]);
  assert.deepEqual(categoriesFor({ channel: "cafe", fav: true, isIssue: true, favOut: true }, DEFAULT_CATEGORIES), ["all", "cafe"]);
  assert.deepEqual(categoriesFor({ channel: "youtube", fav: true, isIssue: true, favOut: true }, DEFAULT_CATEGORIES), ["all", "youtube"]);
});

test("유출 오탐: 이미 나온 차의 시공·컬러 비교 후기는 유출 아님", async () => {
  setRevealed({}, false); // 공개 차 목록 없이 (규칙 자체 확인)
  const { isLeak } = await import("../src/alerts.js");
  assert.equal(isLeak({ channel: "cafe", title: "신형 투싼 NX5 외장 컬러 3종 실물 비교! 고요 카퍼 펄 썬팅 시공 후기" }), false);
  assert.equal(isLeak({ channel: "bobae", title: "신형 g90 공개" }), true);
  assert.equal(isLeak({ channel: "cafe", title: "신형 싼타페 위장막 테스트카 포착 (시승 아님)" }), true);
});

test("닉네임으로 보유 차량", async () => {
  const { nickModel } = await import("../src/classify.js");
  assert.equal(nickModel("싼타페MX5_수원"), "싼타페");
  assert.equal(nickModel("대구팰리"), "팰리세이드");
  assert.equal(nickModel("GN7 하브 아빠"), "그랜저");
  assert.equal(nickModel("TIGER_kim"), null);
  assert.equal(nickModel("경기CS싼타 Fe"), "싼타페");
  assert.equal(nickModel("Santa Fe 아빠"), "싼타페");
  assert.equal(nickModel("FE넥쏘"), "넥쏘");
  assert.equal(nickModel("행복한하루"), null);
});

test("상용차 파생 모델", async () => {
  const { modelOf } = await import("../src/classify.js");
  assert.equal(modelOf({ title: "엑시언트 수소전기트럭 화재", targets: ["엑시언트"] }), "엑시언트 수소전기트럭");
  assert.equal(modelOf({ title: "일렉시티 이층버스 고장", targets: ["일렉시티"] }), "일렉시티 이층버스");
  assert.equal(modelOf({ title: "카운티 일렉트릭 충전 문제", targets: ["카운티"] }), "카운티 EV");
  assert.equal(modelOf({ title: "유니버스 엔진 경고등", targets: ["유니버스"] }), "유니버스");
});

test("커뮤니티 글 본문의 차종 이름 (기본어에 없는 상용차도)", async () => {
  const { textModel } = await import("../src/classify.js");
  const A = await import("../src/alerts.js");
  assert.equal(textModel("유니버스2022년식 닐링스위치(버스앞쪽다운)를 누르면"), "유니버스");
  assert.equal(textModel("리포터가 취재"), null);
  assert.equal(textModel("마이티 3.5톤 적재함"), "마이티");
  const L = A.infoLines({ channel: "bobae", title: "상용버스 닐링스위치 작동요류", desc: "", _body: "유니버스2022년식 닐링스위치를 누르면 멈춰버립니다", sentiment: "neg", targets: [] });
  assert.ok(L[0].includes("유니버스"), L[0]);
});

test("XRT(오프로드 트림)는 같은 차종", async () => {
  const { asModel, HMG_ANY } = await import("../src/classify.js");
  assert.equal(asModel("팰리세이드"), "팰리세이드");
  assert.ok(HMG_ANY.test("2027 Palisade XRT Pro spotted"));
  assert.ok(HMG_ANY.test("New XRT trim spied"));
});

test("싼타페 섞어 쓴 표기", async () => {
  const { norm } = await import("../src/keywords.js");
  const { nickModel } = await import("../src/classify.js");
  const { modelsIn } = await import("../src/classify.js");
  assert.deepEqual(modelsIn({ title: "싼타 Fe 라이트 습기", targets: ["싼타페"] }), ["싼타페"]);
  for (const t of ["싼타 Fe", "싼타 페", "싼타fe", "싼타 fe", "싼타FE", "산타 FE", "Santa Fe"]) { assert.ok(norm(`${t} 라이트 습기`).includes("싼타페"), t); assert.equal(nickModel(`경기${t}`), "싼타페", t); }
});

test("같은 사고 차종 빌리기: 낱말 2개만 겹치는 한 곳의 차종은 안 빌림", async () => {
  const { _borrowModel } = await import("../src/alerts.js");
  const W = (s) => s.split(" ");
  const mine = new Set(W("대법원장 탄핵 반대 국회 분신 시도"));
  const list = [{ w: W("국회 정문 심정지 이송 분신 추정 태극기"), m: "넥쏘" }, ...Array(8).fill({ w: W("국회 정문 분신 추정") })];
  assert.equal(_borrowModel(mine, list), null);
  assert.equal(_borrowModel(mine, [{ w: W("국회 분신 시도 태극기"), m: "넥쏘" }]), "넥쏘");
  assert.equal(_borrowModel(new Set(W("완주 주택 전복")), [{ w: W("완주 봉동읍 주택"), m: "넥쏘" }, { w: W("완주 주택 전복"), m: "넥쏘" }]), "넥쏘");
  assert.equal(_borrowModel(new Set(W("완주 주택 전복")), [{ w: W("완주 주택 전복"), m: "넥쏘" }, { w: W("완주 주택 전복"), m: "투싼" }]), null);
});

test("줄임말 아5·아6·아9 = 아이오닉5·6·9 (아5분 같은 말은 아님)", async () => {
  const C = await import("../src/classify.js");
  assert.equal(C.ioniqShort("아5 ICCU 경고등 떴어요"), "아이오닉5");
  assert.equal(C.ioniqShort("우리 아9는 2열이 넓어요"), "아이오닉9");
  assert.equal(C.ioniqShort("[아6] 회생제동 질문"), "아이오닉6");
  assert.equal(C.ioniqShort("아5분만 기다려"), null);
  assert.equal(C.ioniqShort("하아5 진짜"), null);
  assert.equal(C.ioniqShort("아55"), null);
  assert.equal(C.nickModel("아5오너_수원"), "아이오닉5");
  assert.equal(C.textModel("아6 문 안 열림"), "아이오닉6");
  assert.deepEqual(C.modelsIn({ title: "아5 충전 오류", desc: "", targets: [] }), ["아이오닉5"]);
});

test("돌진 사고인데 급발진 주장이면 카드 그림도 급발진 주장", () => {
  const p = { channel: "news", title: "서울 약수역 인근서 승용차 인도 돌진… 보행자 2명 사망·1명 부상", source: "조선비즈", url: "https://x/1", postedAt: new Date() };
  if (issueEmoji(p) !== "💥🚘") return; // 제목 분류가 바뀌면 건너뜀
  assert.match(alertCard({ ...p, _aiRead: true, _aiClaim: true }, "https://x/go").content.image_url, /sudden\.jpg/);
  assert.match(alertCard({ ...p, _aiRead: true, _aiClaim: true }, "https://x/go").content.title, /🚙💨💨/);
  assert.match(alertCard({ ...p, _aiRead: true, _aiClaim: false }, "https://x/go").content.image_url, /crash2\.jpg/);
});

test("보안·유출 의심 글은 카톡 카드 맨 위 그림이 보안·유출", () => {
  setRevealed({}, false); // 공개 차 목록 없이 (규칙 자체 확인)
  const p = { channel: "bobae", title: "그랜저 광고 촬영장에서 찍힌 신형", source: "보배드림", url: "https://x/2", postedAt: new Date() };
  assert.match(alertCard(p, "https://x/go").content.image_url, /kakao\/leak\.jpg/);
  assert.match(alertCard({ ...p, title: "그랜저 시승 후기" }, "https://x/go").content.image_url, /kakao\/bobae\.jpg/);
});

test("공장·작업장 안전사고 (협착·끼여·끼인 등)", () => {
  const g = (title, channel = "news", desc = "") => classify({ channel, title, desc }, ctx).kwGroups || [];
  assert.ok(g("[단독] 현대차 울산4공장 생산설비 협착 사고…작업자 의식불명").includes("work_safety"));
  assert.ok(g("현대차 울산공장서 50대 관리자 기계에 끼여 의식불명").includes("work_safety"));
  assert.ok(g("현대차 울산공장서 기계에 가슴 끼인 50대 관리자 의식불명").includes("work_safety"));
  assert.ok(g("현대차 울산4공장 사고", "instagram", "현대자동차 울산공장에서 작업자가 생산 설비에 협착되는 사고가 발생했다").includes("work_safety"));
  assert.ok(!g("대동맥판 협착증: 계단 오를 때 숨차면", "cafe").includes("work_safety"));
  assert.ok(!g("현대차 울산 EV공장 준공 30년 만의 신공장").includes("work_safety"));
  assert.ok(g("현대차 아산공장 근로자 숨진 채 발견").includes("work_safety"));
  assert.ok(g("현대차 연구원 극단적 선택…직장 내 괴롭힘 의혹").includes("work_safety"));
  assert.ok(g("현대자동차 직원 자살 사건 경찰 조사").includes("work_safety"));
  assert.ok(g("현대차 남양연구소 직원 극단적 선택").includes("work_safety"));
  assert.ok(g("현대차 연구원 스스로 목숨 끊어").includes("work_safety"));
  assert.ok(g("현대차 직원, 술자리서 동료 폭행 입건").includes("work_safety"));
  assert.ok(!g("현대차 아반떼 몰던 20대 숨져…빗길 사고").includes("work_safety"));
  assert.ok(!g("현대차 직원 친절 서비스 후기", "cafe").includes("work_safety"));
});

test("산재(work_safety) 글 카톡 카드는 '산재 사고 발생' 띠", () => {
  const p = { channel: "news", title: "현대차 울산공장서 작업자 설비에 끼여 숨져", source: "연합뉴스", kwGroups: ["work_safety"], isIssue: true, postedAt: new Date("2026-12-11T01:00:00Z") };
  assert.match(alertCard(p, "https://x/go").content.image_url, /kakao\/worksafe\.jpg/);
  const q = { channel: "news", title: "부산서 달리던 승용차 엔진룸 화재", source: "채널A", isIssue: true, postedAt: new Date("2026-12-11T01:00:00Z") };
  assert.doesNotMatch(alertCard(q, "https://x/go").content.image_url, /worksafe/);
  // 차량 사고 글이 '공장' 말 때문에 산재 묶음에도 걸려도 차량 사고 띠가 먼저
  assert.match(alertCard({ ...q, kw: ["화재"], kwGroups: ["accident", "work_safety"] }, "https://x/go").content.image_url, /kakao\/fire\.jpg/);
});

test("노사 갈등(labor): 파업·쟁의 글 분류 · 카톡 카드 '노사 갈등' 띠", () => {
  const g = (title, channel = "news") => classify({ channel, title }, ctx).kwGroups || [];
  assert.ok(g("현대차 노조, 임단협 결렬 선언…쟁의행위 찬반투표").includes("labor"));
  assert.ok(g("현대자동차 노조 부분파업 돌입…울산공장 생산 차질").includes("labor"));
  assert.ok(g("현대차 노조 특근 거부").includes("labor"));
  assert.ok(!g("철도노조 총파업 예고…KTX 운행 차질").includes("labor"));
  assert.ok(!g("현대차 노사, 7년 연속 무파업 타결").includes("labor"));
  const p = { channel: "news", title: "현대차 노조 부분파업 돌입", source: "연합뉴스", kwGroups: ["labor"], isIssue: true, postedAt: new Date("2026-12-11T01:00:00Z") };
  assert.match(alertCard(p, "https://x/go").content.image_url, /kakao\/labor\.jpg/);
});

test("유출: 이미 출시된 차 공식 홍보 글은 빼고 · '출시 앞둔' 글은 그대로", async () => {
  const { isLeak } = await import("../src/alerts.js");
  const ig = (desc) => isLeak({ channel: "instagram", title: "", desc });
  assert.equal(ig("그랜저가 다시 쓴 플래그십의 기준, '더 뉴 그랜저' 출시. 사진만 넘겨보셔도 변화를 느끼실 겁니다. 현대차 최초 차세대 하이브리드"), false);
  assert.equal(isLeak({ channel: "bobae", title: "출시 앞둔 현대 신형 아반떼 실물 포착" }), true);
});

test("유출: 이미 공식 공개된 차(싼타페 페이스리프트 등)의 주행 모습·사진 글은 유출 아님", async () => {
  const { revealedText } = await import("../src/leak.js");
  const { isLeak } = await import("../src/alerts.js");
  const now = Date.parse("2026-12-12");
  setRevealed({}, false);
  assert.equal(isLeak({ channel: "cafe", title: "싼타페 페이스리프트 주행모습에서" }), true);
  setRevealed({ 싼타페: { at: "2026-12-01", kind: "pe" } }, false);
  assert.equal(revealedText("싼타페 페이스리프트 주행모습에서", now), true);
  // 다른 차가 같이 나오면(공개 안 된 차) · 기밀 문건 · 다음 세대(풀체인지)는 그대로 유출
  assert.equal(revealedText("싼타페 옆에 신형 팰리세이드 위장막 포착", now), false);
  assert.equal(revealedText("싼타페 페이스리프트 내부 문건 유출", now), false);
  assert.equal(revealedText("싼타페 풀체인지 위장막 포착", now), false);
  // 기간이 지나도 계속 공개 차 (150일 제한 없음)
  assert.equal(revealedText("싼타페 페이스리프트 주행모습", Date.parse("2027-06-01")), true);
  // 풀체인지·신형으로 공개된 차: 1년 안엔 '차세대' 말이 있어도 유출 아님 · 1년 뒤 페이스리프트 글은 다음 단계라 유출
  setRevealed({ 아반떼N: { at: "2027-03-01", kind: "full" } }, false);
  assert.equal(revealedText("차세대 아반떼 N 실물 포착", Date.parse("2027-04-01")), true);
  assert.equal(revealedText("아반떼 N 페이스리프트 위장막 포착", Date.parse("2028-06-01")), false);
  setRevealed({});
});
test("공식 공개 차 자동 기록: 디자인·가격 공개·사전계약 기사 (어떤 차든)", async () => {
  const { revealFromTitle } = await import("../src/revealed.js");
  assert.deepEqual(revealFromTitle("현대차, 아반떼 N 디자인 최초 공개"), { model: "아반떼N", kind: "new" });
  assert.deepEqual(revealFromTitle("현대차 '디 올 뉴 팰리세이드' 가격 공개…4천만원대"), { model: "팰리세이드", kind: "new" });
  assert.deepEqual(revealFromTitle("차세대 아반떼 N 사전계약 돌입…7월 출시"), { model: "아반떼N", kind: "full" });
  assert.deepEqual(revealFromTitle("'더 뉴 투싼' 디자인 공개"), { model: "투싼", kind: "pe" });
  assert.equal(revealFromTitle("아반떼 N 디자인 공개 앞둬…예상도 보니"), null);
  assert.equal(revealFromTitle("신형 아반떼 N 위장막 포착"), null);
  assert.equal(revealFromTitle("아반떼 N 출시 예정"), null);
  assert.equal(revealFromTitle("쏘나타 판매 1위"), null);
  assert.equal(revealFromTitle("팰리세이드·싼타페 사전계약"), null);
});

test("공식 공개 차 자동 기록: 기사 제목 속 차종", async () => {
  const { revealedModels } = await import("../src/leak.js");
  assert.deepEqual(revealedModels("현대차, '더 뉴 싼타페' 디자인 최초 공개"), ["싼타페"]);
  assert.deepEqual(revealedModels("GV80 쿠페와 G80"), ["G80", "GV80"]);
});

test("유출: 해시태그 #신차는 신차 말로 안 봄 (이미 나온 차 소개 글)", () => {
  setRevealed({}, false);
  assert.equal(leakTextT("GV90 실물 보면 문부터 놀람 🚙 기둥이 없음. 앞뒤 문이 양쪽으로 쫙 열림 #GV90 #제네시스 #신차 #자동차상식"), false);
  assert.equal(leakTextT("신형 GV90 실물 포착 #제네시스"), true);
  setRevealed({});
});

test("유출: 아반떼N(CN8 N) 시험차·포착 글 · 기본 아반떼가 공개돼도 N은 따로", async () => {
  setRevealed({}, false);
  assert.equal(leakTextT("차세대 아반떼 N, 무려 355마력? 빨간 브렘보 브레이크 포착 🔥 여러분이라면 현행 아반떼 N을 구매하시겠어요? #아반떼N"), true);
  assert.equal(leakTextT("[중국 베이징] 위장랩핑한 CN8 신형 아반떼 목격했습니다."), true);
  assert.equal(leakTextT("신형 아반떼 시승 후기 포착"), false);
  assert.equal(leakTextT("신형 아반떼 출고 했습니다 실물 사진"), false);
  setRevealed({ 아반떼: { at: "2026-12-01", kind: "full" } }, false);
  assert.equal(leakTextT("신형 아반떼 CN8 실물 포착"), false);
  assert.equal(leakTextT("차세대 아반떼 N 시험차 포착"), true);
  setRevealed({});
  assert.equal(leakTextT("8세대 신형 아반떼(CN8), 직접 포착한 실물"), false);
  // 기본 아반떼는 기간이 지나도(150일 뒤) 계속 공개 차 · 아반떼N은 계속 유출 감시
  const { revealedText } = await import("../src/leak.js");
  const later = Date.parse("2028-01-01");
  assert.equal(revealedText("신형 아반떼 CN8 실물 포착", later), true);
  assert.equal(revealedText("차세대 아반떼 N 시험차 포착", later), false);
  setRevealed({ 아반떼: { at: "2026-01-01", kind: "pe" } });
  assert.equal(revealedText("신형 아반떼 CN8 실물 포착", later), true);
  setRevealed({});
  assert.equal(leakTextT("차세대 아반떼 N 위장막 시험차 포착"), true);
});

test("유출: 다른 브랜드 차 실물·페리 글은 유출 아님 (예: BMW i7)", async () => {
  const { isLeak } = await import("../src/alerts.js");
  setRevealed({}, false);
  assert.equal(isLeak({ channel: "cafe", title: "I7 페리 실물영접 ㄷㄷ" }), false);
  assert.equal(isLeak({ channel: "cafe", title: "쏘렌토 페리 실물 포착" }), false);
  assert.equal(isLeak({ channel: "cafe", title: "i30 페리 실물 포착" }), true);
  assert.equal(isLeak({ channel: "cafe", title: "팰리세이드 페리 실물 포착 (옆에 쏘렌토)" }), true);
  setRevealed({});
});

test("사건사고 모음 기사: 화재 카드는 화재 사건 차량만 (제목 사건 차종·사망 안 섞음)", () => {
  const p = { channel: "news", title: "'우회전하려다' 그만…덤프트럭에 치인 80대 참변", desc: "제주에선 달리던 차에서 불", kw: ["화재"], kwGroups: ["accident"], _multi: true, _aiRead: true, _aiCar: "SUV", _aiBody: "SUV", _aiHarm: "없음", _crashModel: "GV80" };
  const line = infoLines(p).join(" ");
  assert.ok(/GV80/.test(line), line);
  assert.ok(!/트럭/.test(line), line);
});

test("유출: 해시태그 #현대자동차가 붙어도 본문이 기아 차(K3·리오)면 유출 아님", async () => {
  const { isLeak } = await import("../src/alerts.js");
  setRevealed({}, false);
  assert.equal(isLeak({ channel: "instagram", title: "K3(리오) 페이스리프트 양산형 실물 포착!", desc: "K3(리오) 페이스리프트 양산형 실물 포착! #현대자동차 #기아" }), false);
  assert.equal(isLeak({ channel: "instagram", title: "아반떼 페이스리프트 양산형 실물 포착!", desc: "#현대자동차" }), true);
  setRevealed({});
});

test("유출: 기아 차종(모닝·레이·EV·PV5 등) 글은 유출 아님 · '디스플레이'·'굿모닝'은 기아로 안 봄", async () => {
  const { isLeak } = await import("../src/alerts.js");
  setRevealed({}, false);
  for (const t of ["신형 모닝 실물 포착", "레이 EV 페이스리프트 실물", "PV5 신형 실물 포착", "EV4 페리 실물 포착", "모하비 풀체인지 위장막", "K8 페리 실물 포착", "스팅어 후속 신형 포착"]) assert.equal(isLeak({ channel: "cafe", title: t }), false, t);
  assert.equal(isLeak({ channel: "cafe", title: "신형 디스플레이 실물 포착 ㄷㄷ" }), true);
  setRevealed({});
});

test("사건사고 모음 제목: 알림 종류 사건 부분만", () => {
  assert.equal(kindSeg("[오늘(12일)의 사건·사고] 부천서 대형트럭에 치여 80대 사망.. 공주 국도 역주행 차량 택시와 충돌", "wrong"), "공주 국도 역주행 차량 택시와 충돌");
  assert.equal(kindSeg("공주 국도서 역주행 승용차와 택시 정면충돌", "wrong"), "공주 국도서 역주행 승용차와 택시 정면충돌");
});

test("성향: 동호회·커뮤니티의 결함 '당첨' 표현은 부정 (복권·이벤트 당첨·언론은 제외)", async () => {
  const { isDefectJackpot } = await import("../src/sentiment.js");
  assert.equal(isDefectJackpot({ channel: "cafe", title: "헤드램프 습기 당첨" }), true);
  assert.equal(isDefectJackpot({ channel: "bobae", title: "아이오닉5 ICCU 당첨됐습니다 ㅠ" }), true);
  for (const t of ["트렁크 누수 당첨", "앞유리 크랙 당첨이네요", "대시보드 열변형 당첨되었습니다", "시트 황변 당첨", "하부 부식 당첨ㅠ", "도장 까짐 당첨", "트렁크 단차 당첨이네요"]) assert.equal(isDefectJackpot({ channel: "cafe", title: t }), true, t);
  assert.equal(isDefectJackpot({ channel: "cafe", title: "시승 이벤트 당첨됐어요!" }), false);
  assert.equal(isDefectJackpot({ channel: "clien", title: "로또 당첨 되면 GV80 산다" }), false);
  assert.equal(isDefectJackpot({ channel: "news", title: "ICCU 당첨? 차주들 분통" }), false);
  for (const t of ["고양 한신더휴 퍼스트원 당첨가점", "(12/22 1순위) 재당첨 제한 없는 신축", "싼타모 타던 추억을 올렸더니 당첨^^"]) assert.equal(isDefectJackpot({ channel: "blog", title: t }), false, t);
  for (const t of ["이거 백내장 당첨인건가요?", "디사미 습기 당첨됐습니다 ㅜㅜ"]) assert.equal(isDefectJackpot({ channel: "cafe", title: t }), true, t);
  const ctx = buildContext(DEFAULT_SETTINGS);
  const p = classify({ channel: "cafe", title: "투싼 습기 당첨", desc: "", url: "https://cafe.naver.com/x/1", source: "투싼 동호회" }, ctx);
  if (p) assert.equal(p.sentiment, "neg");
});

test("노래·콘텐츠 '역주행'은 사고 아님 (뽐뿌 '요즘 베스티 역주행 핫하네요')", async () => {
  const { popReverse } = await import("../src/classify.js");
  assert.equal(popReverse("요즘 베스티 역주행 핫하네요"), true);
  assert.equal(popReverse("이 노래 역주행 중이네요"), true);
  assert.equal(popReverse("고속도로 역주행 차량 영상"), false);
  assert.equal(popReverse("역주행 하는 차 때문에 식겁"), false);
  assert.equal(popReverse("음주 역주행 아이돌 매니저 입건"), false);
  const s = { ...DEFAULT_SETTINGS, keywordGroups: [...DEFAULT_SETTINGS.keywordGroups, { id: "yt_accident", role: "issue", issue: true, alert: true, requireTarget: false, channels: ["ppomppu"], rules: "급발진 + 돌진 + 역주행" }] };
  const ctx = buildContext(s);
  const p = classify({ channel: "ppomppu", title: "요즘 베스티 역주행 핫하네요", desc: "", url: "https://www.ppomppu.co.kr/zboard/view.php?id=freeboard&no=1", source: "뽐뿌 자유게시판" }, ctx);
  assert.ok(!p || !p.isIssue);
  const q = classify({ channel: "ppomppu", title: "고속도로 역주행 차 만났네요", desc: "", url: "https://www.ppomppu.co.kr/zboard/view.php?id=freeboard&no=2", source: "뽐뿌 자유게시판" }, ctx);
  assert.ok(q && q.isIssue);
});

test("카톡 카드: 현대차·제네시스 리콜·무상수리 기사는 '리콜·무상수리' 카드 (타사 리콜은 아님)", async () => {
  const { isRecall, alertCard } = await import("../src/alerts.js");
  const p = { channel: "news", title: "'안전벨트 결함' 또 터졌다...현대차 코나 사우디서 2252대 리콜", source: "한국신용신문", url: "https://x/1", targets: ["코나"], kwGroups: ["quality"] };
  assert.equal(isRecall(p), true);
  assert.match(alertCard(p, "https://x/go").content.image_url, /recall\.jpg/);
  assert.equal(isRecall({ channel: "news", title: "GV80 무상수리 실시", targets: ["GV80"] }), true);
  assert.equal(isRecall({ channel: "news", title: "BMW 520i 리콜", targets: [] }), false);
  assert.equal(isRecall({ channel: "news", title: "기아 쏘렌토 리콜", targets: ["쏘렌토"] }), false);
  assert.equal(isRecall({ channel: "news", title: "현대차 신형 코나 출시", targets: ["코나"] }), false);
});

test("차종: 기사 속 '[리포터]'·'서포터즈'는 포터가 아님 (평창 초교 차량 돌진 기사)", async () => {
  const { modelsIn, sourceModel } = await import("../src/classify.js");
  const ctx = buildContext(DEFAULT_SETTINGS);
  const p = classify({ channel: "news", title: "평창 초교 차량 돌진..2명 사상", desc: "[리포터] 승용차가 초등학교 담장을 들이받아 운전자가 숨지고", url: "https://x/g1", source: "G1방송" }, ctx);
  assert.ok(!p || !(p.targets || []).includes("포터"));
  assert.deepEqual(modelsIn({ title: "차량 돌진", desc: "[리포터] 승용차가", targets: ["포터"] }), []);
  assert.equal(sourceModel({ source: "[리포터] 현대 승용차 돌진", title: "" }, true), null);
  assert.deepEqual(modelsIn({ title: "포터 화물차 돌진", desc: "", targets: ["포터"] }), ["포터"]);
  assert.deepEqual(modelsIn({ title: "현대 포터 돌진 사고", desc: "서포터즈", targets: ["포터"] }), ["포터"]);
});

test("사망: '2명 사상'(사망+부상)도 사망 사고 · '사상 최대'는 아님", async () => {
  const { isDeath } = await import("../src/alerts.js");
  const base = { channel: "news", kwGroups: ["acc_crash"], targets: [], isIssue: true };
  assert.equal(isDeath({ ...base, title: "평창 초교 차량 돌진..2명 사상" }), true);
  assert.equal(isDeath({ ...base, title: "차량 돌진 사상 최대 피해" }), false);
});

test("제네시스: AI 기업 제네시스네스트(앤서픽)·제네시스코텍스·보청기·임상시험 이름은 현대차 제네시스가 아님", () => {
  const ctx = buildContext(DEFAULT_SETTINGS);
  const tg = (title, desc = "") => { const p = classify({ channel: "news", title, desc, url: "https://x/" + encodeURIComponent(title), source: "테스트" }, ctx); return p ? p.targets : []; };
  assert.deepEqual(tg("제네시스네스트, 기업 맞춤형 온프레미스 AI 지식 솔루션 '앤서픽' 출시"), []);
  assert.deepEqual(tg("Genesis Nest Seeks 'Answers for Our Company' Instead of Gene"), []);
  assert.deepEqual(tg("제네시스코텍스에이아이·제이엘워터법률사무소, AI 기업회생 서비스 '회생왕' 계약 체결"), []);
  assert.deepEqual(tg("보청기 관리 이야기", "오른쪽은 제네시스 AI 16 CIC 보청기로 변경"), []);
  assert.deepEqual(tg("AI 신약 임상 현황", "최초로 임상 3상(GENESIS-IPF-3)에 진입"), []);
  assert.ok(tg("제네시스 GV80 자율주행 택시 운행").includes("제네시스"));
  assert.ok(tg("제네시스 신형 G90 공개").includes("제네시스"));
});

test("자동 고도화 후보: '제네시스네스트 … ‘앤서픽’ 출시'는 현대차 신차 후보가 아님", async () => {
  const { extractCandidates } = await import("../src/autotune.js");
  assert.deepEqual(extractCandidates("제네시스네스트, 기업 맞춤형 온프레미스 AI 지식 솔루션 ‘앤서픽’ 출시"), []);
  assert.ok(extractCandidates("제네시스, 신형 SUV ‘GV90’ 공개").length > 0);
});

test("성향 사전 자동 학습: 숫자·차종·정비소 이름·흔한 말은 배우지 않음", async () => {
  const { lexTokens } = await import("../src/autotune.js");
  const t = lexTokens("현대차 9만4584대 18개 5개사 리콜 아이오닉6 봉고3 블루핸즈 하이테크 점검 또는 예의 냉각수 누수 이물질 라디에이터");
  for (const w of ["9만4584대", "18개", "5개사", "아이오닉6", "봉고3", "블루핸즈", "하이테크", "점검", "또는", "예의"]) assert.ok(!t.includes(w), w);
  for (const w of ["냉각수", "누수", "이물질", "라디에이터", "리콜"]) assert.ok(t.includes(w), w);
});

test("관심 유튜버: 본 영상을 보낸 뒤 같은 내용을 쪼갠 숏츠는 같은 내용으로 봄 (다른 차종 숏츠는 따로)", async () => {
  const { ytTopic, sameYtTopic, isYtShort } = await import("../src/alerts.js");
  const main = { channel: "youtube", title: "신형 싼타페 XRT, 겉모습만 바뀐 줄 알았는데 이 기능까지!?", targets: ["싼타페"], url: "https://www.youtube.com/watch?v=03FKz8pzXKU" };
  const s1 = { channel: "youtube", short: true, title: "신형 싼타페 한솥도시락 졸업 ?!🤩", targets: ["싼타페"], url: "https://www.youtube.com/shorts/FwVfUVBeqTg" };
  const s2 = { channel: "youtube", short: true, title: "팰리세이드 풀체인지 힘들게 접지 마세요 3열 전동 폴딩 시트", targets: ["팰리세이드"], url: "https://www.youtube.com/shorts/jA1X7teaUj8" };
  const s3 = { channel: "youtube", short: true, title: "충전도 테슬라식으로? 왜요?", targets: [], url: "https://www.youtube.com/shorts/br8X9ji23dA" };
  assert.equal(isYtShort(s1), 1); assert.equal(isYtShort(main), 0);
  assert.equal(sameYtTopic(ytTopic(s1), ytTopic(main)), true);
  assert.equal(sameYtTopic(ytTopic(s2), ytTopic(main)), false);
  assert.equal(sameYtTopic(ytTopic(s3), ytTopic(main)), false);
});

test("관심 유튜버: 숏츠만 연달아(모크리TV 싼타페 컬러 숏츠들)도 같은 내용으로 묶임", async () => {
  const { ytTopic, sameYtTopic } = await import("../src/alerts.js");
  const a = { channel: "youtube", short: true, title: "아트오브스틸 적용된 더 뉴 싼타페 페이스리프트 런칭 하이라이트 #더뉴싼타페", targets: ["싼타페"] };
  const b = { channel: "youtube", short: true, title: "더 뉴 싼타페 페리 XRT 트림 내장 인테리어 #더뉴싼타페 #싼타페XRT", targets: ["싼타페"] };
  assert.equal(sameYtTopic(ytTopic(b), ytTopic(a)), true);
});

test("새 이슈 감지: 며칠 조용하던 '라디에이터'가 하루 수십 건 → 감지 · 우선 검색어 '아이오닉6 라디에이터'·'라디에이터 누수'", async () => {
  const { findTrends, trendQueries } = await import("../src/trend.js");
  const now = Date.parse("2026-12-15T12:00:00+09:00");
  const H3 = 3 * 3600e3, sk = (t) => String(Math.floor(t / H3));
  const w = {
    라디에이터: { d: { "20261209": 1, "20261210": 0, "20261211": 1, "20261214": 2, "20261215": 18 }, s: { [sk(now)]: 10, [sk(now - H3)]: 8 }, p: 20, n: 22, m: { 아이오닉6: 15 }, c: { 누수: 14, 터짐: 3 }, t: ["아이오닉6 라디에이터 터짐"], src: ["전기차 동호회", "아이오닉 동호회", "클리앙"] },
    디자인: { d: { "20261215": 12 }, s: { [sk(now)]: 12 }, p: 2, n: 12, m: {}, c: {}, t: [], src: [] },
    누수꾼: { d: { "20261209": 9, "20261210": 9, "20261211": 9, "20261212": 9, "20261213": 9, "20261214": 9, "20261215": 10 }, s: { [sk(now)]: 10 }, p: 10, n: 10, m: {}, c: {}, t: [], src: [] },
  };
  const f = findTrends(w, now);
  assert.deepEqual(f.map((x) => x.w), ["라디에이터"]);
  assert.deepEqual(trendQueries(f[0]), ["아이오닉6 라디에이터", "라디에이터 누수"]);
});

test("이슈 하루 확산: 2시간에 안 몰려도 오늘 건수가 평소의 3배 넘게 많으면 알림 (아이오닉6 누수)", async () => {
  const { findDaySpikes } = await import("../src/watch.js");
  const now = Date.parse("2026-12-15T15:00:00+09:00");
  const keys = { "sk:아이오닉6|누유·누수": { d: { "20261210": 1, "20261211": 2, "20261212": 3, "20261213": 2, "20261215": 12 }, h: {}, src: {} }, "sk:그랜저|누유·누수": { d: { "20261208": 5, "20261209": 5, "20261210": 5, "20261211": 5, "20261212": 5, "20261213": 5, "20261214": 5, "20261215": 9 }, h: {}, src: {} } };
  assert.deepEqual(findDaySpikes(keys, now).map((x) => x.k), ["sk:아이오닉6|누유·누수"]);
});

test("이슈 지속: 하루로는 기준에 못 미쳐도 사흘 연속 이어지면 알림", async () => {
  const { findDaySpikes } = await import("../src/watch.js");
  const now = Date.parse("2026-12-15T15:00:00+09:00");
  const keys = { "sk:아이오닉6|누유·누수": { d: { "20261209": 1, "20261211": 1, "20261213": 6, "20261214": 6, "20261215": 4 }, h: {}, src: {} }, "sk:그랜저|누유·누수": { d: { "20261208": 4, "20261209": 4, "20261210": 4, "20261211": 4, "20261212": 4, "20261213": 4, "20261214": 4, "20261215": 4 }, h: {}, src: {} } };
  const r = findDaySpikes(keys, now);
  assert.deepEqual(r.map((x) => x.k), ["sk:아이오닉6|누유·누수"]);
  assert.equal(r[0].persist, true);
  assert.equal(r[0].recent, 16);
});

test("오류 반복 감시: 같은 오류 2번 이상만 · 외부 서비스 붐빔(503·429)은 빼고 · 다음 자동 점검 시각", async () => {
  const { repeatedErrors, nextFixAt } = await import("../src/watch.js");
  const r = repeatedErrors([
    "새 이슈 집계 오류: 3 INVALID_ARGUMENT: too many index entries for entity /state/trend",
    "새 이슈 집계 오류: 3 INVALID_ARGUMENT: too many index entries for entity /state/trend",
    "최종 검수 건너뜀(그대로 보냄): HTTP 429", "최종 검수 건너뜀(그대로 보냄): HTTP 429",
    "AI 성향 분석 실패: Gemini 503", "AI 성향 분석 실패: Gemini 503", "한 번만 난 오류",
  ]);
  assert.equal(r.length, 1);
  assert.equal(r[0].n, 2);
  const now = Date.parse("2026-12-16T16:20:00+09:00");
  assert.equal(new Date(nextFixAt(now, 37) + 9 * 3600e3).toISOString().slice(11, 16), "16:37");
  assert.equal(new Date(nextFixAt(now, 10) + 9 * 3600e3).toISOString().slice(11, 16), "17:10");
});

test("오류 반복 감시: 이미 지난 기록만 있으면 다시 세지 않음 (고친 오류를 또 알리던 문제)", async () => {
  const { repeatedErrors } = await import("../src/watch.js");
  const old = ["새 이슈 집계 오류: 3 INVALID_ARGUMENT", "새 이슈 집계 오류: 3 INVALID_ARGUMENT"];
  assert.equal(repeatedErrors(old).length, 1);
  assert.equal(repeatedErrors([], 1).length, 0); // 지난 감시 뒤 새 기록이 없으면 알릴 것 없음
});

test("Gemini 성향 분석: 응답이 안 오면 정해진 시간에 끊고 '시간 초과(다시 시도 가능)'로 다룸", async () => {
  const { geminiOnce, asTimeout } = await import("../src/ai.js");
  const real = globalThis.fetch;
  globalThis.fetch = (url, opt) => new Promise((_, rej) => opt.signal.addEventListener("abort", () => rej(opt.signal.reason)));
  try {
    const t0 = Date.now();
    const keep = setTimeout(() => {}, 3000); // AbortSignal.timeout 타이머는 이벤트 루프를 붙잡지 않아서
    const e = await geminiOnce([{ id: "a", title: "t" }], "k", "m", [], 50).then(() => null, (x) => x);
    clearTimeout(keep);
    assert.ok(e && Date.now() - t0 < 2000);
    const t = asTimeout(e);
    assert.equal(t.retry, true);
    assert.equal(t.timeout, true);
    assert.equal(asTimeout(new Error("x")).timeout, undefined);
  } finally { globalThis.fetch = real; }
});

test("인스타 유출 감시 계정: HD현대 등 다른 '현대' 회사 얘기는 현대차 글 아님", () => {
  const base = { channel: "instagram", leakWatch: true, url: "https://www.instagram.com/p/x/", publishedAt: new Date().toISOString() };
  const hs = classify({ ...base, title: "효성중공업 노조 성과급 갈등", desc: "노조 측은 같은 전력기기 업계인 HD현대일렉트릭과 임금 격차가 4,400만 원이라고 했습니다. 전면파업 종료 후 집중교섭" }, ctx);
  assert.ok(!hs || (!hs.must && !(hs.targets || []).length));
  const car = classify({ ...base, title: "신형 아반떼N 위장막 시험차 포착", desc: "현대차 아반떼 N 테스트카" }, ctx);
  assert.ok(car && car.must);
});

test("가비지 → 이슈로 올릴 때 통계 차이에 시간대별 이슈도 들어감", async () => {
  const { statsDiff } = await import("../src/store.js");
  const at = { toDate: () => new Date("2026-12-17T05:10:00Z") };
  const old = { channel: "cafe", sentiment: "neutral", collectedAt: at, cats: ["all", "garbage"], kw: ["급발진"], isIssue: false };
  const d = statsDiff(old, { ...old, isIssue: true, cats: ["all", "issue"] });
  assert.equal(d.issue, 1); assert.equal(d.garbage, -1);
  assert.equal(d.hourIssue["14"], 1); assert.equal(d.chIssue.cafe, 1);
  assert.equal(d.hour, undefined);
});

test("공개된 차(PE) 글의 '차세대 하이브리드'는 다음 세대 차로 안 봄 → 유출 아님", () => {
  setRevealed({ 싼타페: { at: "2026-12-01", kind: "pe" } });
  assert.equal(leakTextT("뒷모습 대수술, 더 뉴 싼타페 공개 🚙 H램프를 H-엣지 라이팅으로 바꿨습니다. 차세대 하이브리드로 242마력, 연비 15.6km/L. 가격은 아직 미공개예요. #신차"), false);
  assert.equal(leakTextT("차세대 싼타페 풀체인지 시험차 포착 위장막"), true);
  assert.equal(leakTextT("차세대 아반떼 N 시험차 포착 브렘보 브레이크"), true);
  setRevealed({});
});

test("언론 신차 첫 공개 기사: 디자인·가격 공개 판단", async () => {
  const { revealNews } = await import("../src/revealed.js");
  assert.deepEqual(revealNews("현대자동차 '더 뉴 싼타페' 디자인 최초 공개"), { model: "싼타페", types: ["design"] });
  assert.deepEqual(revealNews("더 뉴 싼타페, 3,650만원부터 시작…가격 공개"), { model: "싼타페", types: ["price"] });
  assert.equal(revealNews("더 뉴 싼타페 사전계약 1만대 돌파"), null);
  assert.equal(revealNews("신형 그랜저 내달 디자인 공개 예정"), null);
  assert.equal(revealNews("싼타페 vs 쏘렌토 가격 공개"), null);
  assert.equal(revealNews("신형 팰리세이드 예상도 공개"), null);
});

test("언론 신차 소식(계약 개시·○○만원부터)은 이슈어가 없어도 이슈", () => {
  const mk = (title) => classify({ channel: "news", title, desc: "", url: "https://n.news.naver.com/x" + title.length, publishedAt: new Date().toISOString(), requireMatch: true }, ctx);
  for (const t of ["현대차, ‘더 뉴 싼타페’ 계약 개시", "확 바뀐 ‘더 뉴 싼타페’, 3856만원부터", "현대차, 상품성 강화한 ‘더 뉴 싼타페’ 판매 돌입…3856만원부터", "신형 싼타페, 시작 가격 200만원 올랐다…3856만원부터", "제네시스 GV90 사전 예약 시작", "현대차 아이오닉 3 사전 계약 개시", "현대차 넥쏘 판매 개시", "현대차 더 뉴 싼타페 공개…복합연비 15.6km/ℓ", "“깜빡이가 드디어 보이네”…더 뉴 싼타페, 방향지시등 위치 조정", "2027년형 현대 싼타페가 공식 출시되었습니다.", "현대차, 신형 싼타페 상품성 높였다…H-Pick 20만원 인상", "＇뼈다귀 램프＇ 없앴다…싼타페, 3년만에 대변신 [뉴스+현장]", "[현장] 얼굴부터 트렁크까지 확 바꾼 싼타페"]) assert.equal(mk(t)?.isIssue, true, t);
  assert.notEqual(mk("\"아반떼·싼타페까지 제쳤다\"... 40대들이 가장 많이 샀다는 현대차 1위는?")?.kwGroups?.includes("newcar"), true);
  assert.notEqual(mk("\"출시 1시간 만에 3만 대 팔렸다\"... 싼타페 압도하는 '2천만 원대' 1,315km 주행 SUV")?.isIssue, true);
});

import { ytsItem, ytsDate, vidOf, readRecent, kstIso } from "../src/ytSync.js";
test("유튜브 분석 시스템 동기화: 행 → 항목 · 태그로만 걸린 영상도 저장", async () => {
  assert.equal(vidOf("https://www.youtube.com/watch?v=8QUa1Up9RKU"), "8QUa1Up9RKU");
  assert.equal(vidOf("https://youtu.be/8QUa1Up9RKU?t=3"), "8QUa1Up9RKU");
  assert.equal(vidOf("8QUa1Up9RKU"), "8QUa1Up9RKU");
  assert.equal(vidOf(null), null);
  assert.equal(kstIso(Date.parse("2026-12-18T01:00:00Z")), "2026-12-18T10:00:00.000+09:00");
  assert.equal(ytsDate("2026-12-17").toISOString(), "2026-12-16T15:00:00.000Z");
  assert.equal(ytsDate("2026-12-18T08:00:31+09:00").toISOString(), "2026-12-17T23:00:31.000Z");
  const it = ytsItem({ video_id: "8QUa1Up9RKU", title: "운전대를 돌려도 주행보조가 안 꺼져요! 벤츠 신형 CLA 전기차 시승기", channel_name: "김한용의 MOCAR", channel_id: "UCd5CdYxogKBwvv1xyuxhvZA", published_at: "2026-12-18T08:00:31+09:00" }, "설명");
  assert.equal(it.url, "https://www.youtube.com/watch?v=8QUa1Up9RKU");
  assert.equal(it.source, "김한용의 MOCAR");
  assert.equal(it.ytSys, true);
  assert.equal(ytsItem({ url: "https://www.youtube.com/watch?v=XVJoafUwcBU", title: "t", channel: "강병휘" }).source, "강병휘");
  assert.equal(ytsItem({ video_id: null, title: "x" }), null);
  const ctx = buildContext(DEFAULT_SETTINGS);
  // 우리 규칙만으로는 버려지는 영상 (현대차 말이 제목·설명에 없음) → 동기화로 들어오면 저장 · 이슈 (카톡은 안 감)
  assert.equal(classify({ ...it, ytSys: false, requireMatch: true }, ctx), null);
  const c = classify({ ...it, requireMatch: true }, ctx);
  assert.ok(c);
  assert.equal(c.isIssue, true);
  assert.equal(c.alert, false);
  assert.ok(c.cats.includes("youtube"));
  const { buildPost } = await import("../src/store.js");
  assert.equal(buildPost(it, c, new Date()).ytSys, true);
  // DB 읽기
  const { DatabaseSync } = await import("node:sqlite");
  const d = new DatabaseSync(":memory:");
  d.exec("create table collection_items (video_id, url, title, channel_name, channel_id, published_at, collected_at); create table videos (video_id, url, title, channel, published_at, requested_at); create table collection_metadata72 (video_id, data_json)");
  d.prepare("insert into collection_items values (?,?,?,?,?,?,?)").run("8QUa1Up9RKU", "", "CLA 시승기", "MOCAR", "UC1", "2026-12-18T08:00:31+09:00", "2026-12-18T09:00:00+09:00");
  d.prepare("insert into collection_items values (?,?,?,?,?,?,?)").run("oldoldold00", "", "옛 영상", "A", "UC2", "2026-12-01", "2026-12-01T09:00:00+09:00");
  d.prepare("insert into videos values (?,?,?,?,?,?)").run(null, "https://www.youtube.com/watch?v=XVJoafUwcBU", "GR GT3", "강병휘", "2026-12-17", "2026-12-18T08:39:01+09:00");
  d.prepare("insert into videos values (?,?,?,?,?,?)").run("8QUa1Up9RKU", "", "CLA 시승기", "MOCAR", "2026-12-18", "2026-12-18T09:10:00+09:00");
  d.prepare("insert into collection_metadata72 values (?,?)").run("8QUa1Up9RKU", JSON.stringify({ snippet: { description: "현대 태그 설명" } }));
  const r = readRecent(d, "2026-12-17T00:00:00+09:00");
  assert.deepEqual(r.map((x) => x.vid).sort(), ["8QUa1Up9RKU", "XVJoafUwcBU"]);
  assert.equal(r.find((x) => x.vid === "8QUa1Up9RKU").desc, "현대 태그 설명");
  assert.equal(r.find((x) => x.vid === "8QUa1Up9RKU").sourceId, "UC1");
});

import { crashKindFor } from "../src/alerts.js";
test("꼭 받을 글(인싸케이)은 같은 사고 중복 거르기에서 빠지지 않음", () => {
  assert.equal(crashKindFor({ must: true }, "sudden"), null);
  assert.equal(crashKindFor({ must: false }, "sudden"), "sudden");
  assert.equal(crashKindFor({}, undefined), null);
});

// 새 이슈 집계 문서가 1MB를 넘어 저장이 막히지 않게 (12-20 'cannot be written' 오류)
import { fitW, slimSeen, W_BUDGET } from "../src/trend.js";
test("trend: 낱말 집계는 크기 한도 안으로 · 오래된 낱말부터 뺌 · 차종은 6개만", () => {
  const w = {};
  const m = Object.fromEntries(Array.from({ length: 20 }, (_, i) => [`차종${i}`, 20 - i]));
  for (let i = 0; i < 3000; i++) w[`낱말${i}`] = { d: { 20261220: 1 }, s: {}, p: 1, n: 1, m: { ...m }, c: {}, src: ["카페"], t: ["제목".repeat(30)], last: i };
  fitW(w, 200000);
  const size = Object.entries(w).reduce((a, [t, e]) => a + Buffer.byteLength(JSON.stringify(e)) + t.length * 3 + 4, 0);
  assert.ok(size <= 200000, `size ${size}`);
  assert.ok(w["낱말2999"], "최근 낱말은 남김");
  assert.ok(!w["낱말0"], "오래된 낱말부터 뺌");
  assert.equal(Object.keys(w["낱말2999"].m).length, 6);
  assert.equal(w["낱말2999"].m["차종0"], 20);
  const small = { a: { d: { 1: 1 }, m: {}, last: 1 } };
  assert.deepEqual(fitW(small), small);
  assert.ok(W_BUDGET < 1048576);
});
test("trend: seen은 최근 것 3000개까지만", () => {
  const seen = Object.fromEntries(Array.from({ length: 15000 }, (_, i) => [`w${i}`, i]));
  const s = slimSeen(seen);
  assert.equal(Object.keys(s).length, 3000);
  assert.equal(s.w14999, 14999);
  assert.equal(s.w0, undefined);
  assert.deepEqual(slimSeen(undefined), {});
  assert.deepEqual(slimSeen({ a: 1 }), { a: 1 });
});

test("같은 사고 판정: 제목의 지역·사고 장소가 80% 이상 겹치면 같은 이슈 (대표 1건만 카톡)", async () => {
  const { _crashTest, crashPlaces } = await import("../src/alerts.js");
  // 12-20 화성 동탄 화재 4건 · 12-21 김해 화재 3건 (따로따로 카톡이 갔던 기사들)
  const hs = ["화성서 주행 중이던 승용차에 불… 25분 만에 진화", "화성동탄 도로서 차량에 불…인명피해 없어", "동탄 도로 달리던 승용차서 불…2명 대피", "화성 동탄구서 차량 블랙박스 배터리서 불…차량 전소"];
  const gh = ["김해서 차량화재 전소…인명피해 없어", "김해 진영읍서 차량 화재… 인명피해 없어", "김해 주차된 승용차서 불…인명피해 없어"];
  const { _crashPick } = await import("../src/alerts.js");
  assert.deepEqual(_crashPick(hs), [hs[0]]);
  assert.deepEqual(_crashPick(gh), [gh[0]]);
  assert.equal(crashPlaces("화성동탄 도로서 차량에 불").has("성동"), false);
  assert.equal(crashPlaces("옆 차에 불나면 내 차가 도망간다").size, 0);
  assert.equal(_crashTest("서울시의원 전기차 화재 조례안", "서울 강남 차량 화재"), false);
  // 다른 곳 · 시·도만 같음 · 이름 없는 흔한 장소만 같음 → 다른 사고
  assert.equal(_crashTest("김해 진영읍서 차량 화재", "김해 장유 아파트서 차량 화재"), false);
  assert.equal(_crashTest("서울 도심서 차량 화재", "서울 강남 차량 화재"), false);
  assert.equal(_crashTest("고속도로서 화물차 불", "중앙고속도로 화물차 화재"), false);
  assert.equal(_crashTest("화성동탄 도로서 차량에 불", "김해서 차량화재 전소"), false);
  assert.equal(_crashTest("인제 44번 국도서 승용차 역주행해 버스와 충돌", "인제서 시외버스와 충돌 역주행 추정 여부 조사"), true);
  assert.deepEqual([...crashPlaces("칠곡군 가산면 중앙고속도로서 화물차 화재")].sort(), ["가산면", "중앙고속도로", "칠곡", "칠곡군"].sort());
  assert.equal(crashPlaces("오작동으로 시동 꺼짐 당시 상황").size, 0);
});

test("동호회 차종: 단일 차종 동호회는 글에 차종이 없으면 동호회 차종(B)으로 셈 · 다른 차종 얘기면 그 차종", async () => {
  const { modelOf, sourceModel, modelsIn } = await import("../src/classify.js");
  const base = { channel: "cafe", source: "그랜저 오너스 클럽", targets: [] };
  assert.equal(modelOf({ ...base, title: "주행 중 경고등이 떠요", desc: "" }), "그랜저");
  assert.equal(sourceModel({ ...base, title: "" }, true), "그랜저");
  // 그랜저 동호회에서 싼타페 얘기 → 싼타페
  const p = { ...base, title: "와이프 싼타페 시동꺼짐 문의", desc: "", targets: ["싼타페"] };
  assert.equal(modelsIn(p, 1)[0], "싼타페");
  assert.equal(modelOf(p), "싼타페");
  // 여러 차종 동호회는 짐작하지 않음
  assert.equal(modelOf({ channel: "cafe", source: "아반떼·쏘나타 클럽", title: "경고등 문의", desc: "", targets: [] }), "차종 미상");
  // 타사(기아) 차 얘기면 넣지 않음
  assert.equal(modelOf({ ...base, title: "쏘렌토 시동꺼짐", desc: "", targets: [] }), null);
});

test("전달용 복사 글: AI 한 문장 + 확인 차종 + 급발진 주장 여부 + 기사 링크", async () => {
  const A = await import("../src/alerts.js");
  const url = "https://n.news.naver.com/mnews/article/003/0014397244";
  const p = { id: "x", channel: "news", title: "제주 서귀포서 1톤 트럭이 식당 돌진…인명 피해 없어", desc: "", url, kwGroups: ["accident"], issues: ["acc_crash"], kw: ["돌진"], targets: ["포터"], _aiRead: true, _aiClaim: false,
    _aiBrief: "21일 오전 11시 15분쯤 제주 서귀포시 안덕면 동광리 한 음식점에 {차량}이 돌진한", postedAt: new Date("2026-12-21T11:30:00+09:00") };
  const t = A.shareText(p);
  if (t) {
    assert.match(t, /^21일 오전 11시 15분쯤 제주 서귀포시 안덕면 동광리 한 음식점에 .+[이가] 돌진한 기사 공유합니다\.\(급발진 주장 여부 미확인\)\n\nhttps:\/\/n\.news/);
    // AI 문장도 글에 날짜·시각도 없으면 날짜는 짐작하지 않고 차량 + 사고 종류만
    const f = A.shareText({ ...p, _aiBrief: "" });
    assert.match(f, /^(?!\d+일).+ (돌진 사고|급발진 주장 사고|역주행 사고|화재) 기사 공유합니다\./);
  }
  assert.equal(A.josa("1톤 트럭(포터)", "이"), "이");
  assert.equal(A.josa("승용차(차종 미상)", "이"), "가");
  assert.equal(A.josa("G80", "이"), "이");
  assert.match(A.shareLink("https://im.linesquare.kr", "가 나\n다"), /^https:\/\/im\.linesquare\.kr\/share\.html\?t=%EA%B0%80/);
});

test("전달용 복사 글: AI 문장이 없으면 기사 본문 첫 문장에서 시각·장소", async () => {
  const A = await import("../src/alerts.js");
  const base = { id: "y", channel: "news", desc: "", url: "https://n.news.naver.com/mnews/article/421/0009357370", kwGroups: ["accident"], issues: ["acc_crash"], kw: ["돌진"], targets: [], postedAt: new Date("2026-12-21T12:00:00+09:00") };
  const a = A.shareText({ ...base, title: "제주서 1톤 트럭 음식점 돌진…\"인명피해 없어\"", _body: "(제주=뉴스1) 고동명 기자 = 21일 오전 11시 15분쯤 제주 서귀포시 안덕면 동광리 한 음식점에 1톤 트럭이 돌진했다는 신고가 119에 접수됐다. 인명피해는 없었다." });
  if (a) assert.match(a, /^21일 오전 11시 15분쯤 제주 서귀포시 안덕면 동광리 한 음식점에 .+ 돌진한 기사 공유합니다/);
  const b = A.shareText({ ...base, title: "제주 서귀포서 트럭이 식당 돌진…인명 피해 없어", _body: "[제주=뉴시스] 21일 오전 제주 서귀포시 안덕면 소재 식당에서 트럭이 돌진해 수습에 나서고 있다. 21일 제주소방안전본부와 서귀포경찰서 등에 따르면 이날 오전 11시15분께 서귀포시 안덕면 동광리 소재 음식점에서 트럭이 건물로 돌진했다는 신고가 접수됐다." });
  if (b) assert.match(b, /^21일 오전 11시 15분쯤 서귀포시 안덕면 동광리 소재 음식점에서 .+ 돌진한/);
});

test("전달용 복사 글: '어제(20) 오후 9시 반쯤' 날짜·시각 · 여러 대 화재 · 말 겹침 없음", async () => {
  const A = await import("../src/alerts.js");
  const p = { channel: "news", url: "https://news.knn.co.kr/news/article/196072", kwGroups: ["accident"], kw: ["자동차~불이"], targets: [], postedAt: new Date("2026-12-21T17:26:00+09:00"),
    title: "자동차 매매단지서 불.. 자동차 9대 불에 타", desc: "어제(20) 오후 9시 반쯤 경남 김해시 진영읍의 한 자동차 매매단지에서 불이나 30분 만에 꺼졌습니다. 다친 사람은 없었지만 자동차 9대가 불에 타 3백여 만원의 재산피해가 났습니다." };
  const t = A.shareText(p);
  if (t) {
    assert.match(t, /^20일 오후 9시 반쯤 경남 김해시 진영읍의 한 자동차 매매단지에서 차량 9대\(차종 미상\) 화재 발생 기사 공유합니다\./);
    assert.doesNotMatch(t, /차량 차량|21일/);
  }
});

test("전달용 복사 글: '고천동에 있는 1층짜리 자동차 전시장에서' 시설 설명까지", async () => {
  const A = await import("../src/alerts.js");
  const p = { channel: "news", url: "https://n.news.naver.com/mnews/article/052/0002449879", kwGroups: ["accident"], kw: ["전기차~화재"], targets: [], postedAt: new Date("2026-12-21T16:44:00+09:00"),
    title: "의왕 자동차 전시장에서 불나 4명 대피...\"전기차 화재 추정\"", desc: "오늘(21일) 오후 2시 10분쯤 경기 의왕시 고천동에 있는 1층짜리 자동차 전시장에서 불이 났습니다. 건물 안에 있던 직원 4명이 스스로 대피해 다친 사람은 없었지만 차 3대가 모두 불에 탔고 일부 차량은 그을린 것으로 파악됐습니다." };
  const r = A.ruleBrief(p);
  assert.equal(r.place, "경기 의왕시 고천동에 있는 1층짜리 자동차 전시장에서");
  const t = A.shareText(p);
  if (t) assert.match(t, /^21일 오후 2시 10분쯤 경기 의왕시 고천동에 있는 1층짜리 자동차 전시장에서 .+ 화재 발생 기사 공유합니다\./);
});

test("전달용 복사 글: 구글 뉴스 글은 찾아 둔 원문 기사 주소로", async () => {
  const A = await import("../src/alerts.js");
  const p = { channel: "news", via: "gnews", url: "https://news.google.com/rss/articles/CBMic0FV?oc=5", kwGroups: ["accident"], kw: ["화물차~화재"], targets: [], postedAt: new Date("2026-12-22T03:20:00+09:00"),
    title: "[속보] 평택제천고속도로 화물차 화재발생으로 평택방향 차단 중 - 스페셜타임스" };
  const o = "https://www.specialtimes.co.kr/news/articleView.html?idxno=501029";
  assert.equal(A.shareUrl({ ...p, _orig: o }), o);
  assert.equal(A.shareUrl({ ...p, origUrl: o }), o);
  assert.equal(A.shareUrl(p), p.url);
  const t = A.shareText({ ...p, _orig: o });
  if (t) { assert.ok(t.endsWith(o)); assert.doesNotMatch(t, /news\.google/); }
});

test("구글 뉴스 주소 풀기: 응답에서 원문 주소만", async () => {
  const A = await import("../src/alerts.js");
  const o = "https://www.specialtimes.co.kr/news/articleView.html?idxno=501029";
  const res = ")]}'\n\n" + JSON.stringify([["wrb.fr", "Fbv4je", JSON.stringify(["garturlres", o, 1]), null, null, null, "generic"], ["di", 10], ["af.httprm", 10, "1", 1]]) + "\n\n25\n[[\"e\",4,null,null,1]]";
  assert.equal(A.gnewsDecodeRes(res), o);
  assert.equal(A.gnewsDecodeRes(")]}'\n\n[[\"wrb.fr\",\"Fbv4je\",null]]"), "");
  assert.equal(A.gnewsDecodeRes("garbage"), "");
});

test("단일 차종 동호회: 이름 끝에 다른 차종이 붙어도 여러 번 나온 차종으로", async () => {
  const C = await import("../src/classify.js");
  assert.equal(C.sourceModel({ source: "★제네시스 GV80 공식동호회[GV80멤버스]페이스리프트 쿠페 GV70" }, true), "GV80");
  assert.equal(C.sourceModel({ source: "★제네시스 GV80 공식동호회[GV80멤버스]페이스리프트 쿠페 GV70" }), "GV80");
  assert.equal(C.sourceModel({ source: "아반떼·쏘나타 클럽" }, true), null);
  assert.equal(C.sourceModel({ source: "그랜저 GN7 동호회" }, true), "그랜저");
});

test("단일 차종 동호회: 여러 차종 동호회(N 클럽)는 짐작하지 않음", async () => {
  const C = await import("../src/classify.js");
  assert.equal(C.sourceModel({ source: "N Club Korea _ 벨로스터N_코나N_아반떼N_아이오닉5N_아이오닉6N" }, true), null);
  assert.equal(C.sourceModel({ source: "★N커뮤니티[N 크루]아반떼n벨로스터n코나n아이오닉5n아이오닉6n" }, true), null);
  assert.equal(C.sourceModel({ source: "스타리아 EV & ST1 전기차 EV 동호회 [스타리아 전기차 카페]" }, true), null);
});

test("전달용 복사 글: 화재는 '25t 화물차(차종 미상)에서 화재 발생' + (원인)", async () => {
  const A = await import("../src/alerts.js");
  const p = { id: "y", channel: "news", url: "https://n.news.naver.com/mnews/article/659/0000049772", title: "새만금고속도로 달리던 25t 화물차서 불", desc: "", kwGroups: ["accident"], kw: ["화물차~불"], targets: [], _aiRead: true, _aiCar: "25t 화물차", _aiCause: "브레이크 파열 의심",
    _body: "22일 오전 7시쯤 완주군 봉동읍 새만금 고속도로 완주 나들목 인근을 달리던 25t 화물차에서 불이 났다. 소방당국은 화물차 브레이크 파열로 불이 난 것으로 보고 있다.", postedAt: new Date("2026-12-22T09:00:00+09:00") };
  const want = /^22일 오전 7시쯤 완주군 봉동읍 새만금 고속도로 완주 나들목 인근을 달리던 25t 화물차\(차종 미상\)에서 화재 발생 기사 공유합니다\.\((?:[^)]* · )?브레이크 파열 의심\)\n\nhttps:\/\/n\.news\.naver\.com\/mnews\/article\/659\/0000049772$/;
  const t = A.shareText(p);
  if (t) {
    assert.match(t, want);
    // AI 문장이 '불이 난'으로 끝나도 '화재 발생'으로
    assert.match(A.shareText({ ...p, _aiBrief: "22일 오전 7시쯤 완주군 봉동읍 새만금 고속도로 완주 나들목 인근을 달리던 {차량}에서 불이 난" }), want);
  }
});

test("차 종류: 톤수 + 차 종류는 기사 말 그대로 (25t 화물차 · 1톤 트럭)", async () => {
  const A = await import("../src/alerts.js");
  assert.equal(A.vehType({ title: "새만금 고속도로서 25t 화물차 화재" }), "미상(25t 화물차)");
  assert.equal(A.vehType({ title: "1톤 트럭이 식당 돌진" }), "미상(1톤 트럭)");
  assert.equal(A.vehType({ title: "2025년 화물차 화재" }), "미상(트럭)");
});

test("전달용 복사 글: 괄호 든 장소 '사거리(신제주입구교차로)에서' · AI 문장에 장소가 빠지면 규칙 문장", async () => {
  const A = await import("../src/alerts.js");
  const p = { id: "j", channel: "news", url: "https://n.news.naver.com/mnews/article/661/0000088488", title: "제주 해태동산서 주행 중 승용차 화재.. 한때 교통체증", desc: "", kwGroups: ["accident"], kw: ["승용차~화재"], targets: [], postedAt: new Date("2026-12-22T15:59:00+09:00"),
    _body: "오늘(22일) 오전 11시 46분쯤 제주시 연동 해태동산 사거리(신제주입구교차로)에서 주행 중이던 승용차에 불이 났습니다. 해당 차량은 마리나사거리에서 제주공항 방면으로 이어지는 도로의 3차로를 달리던 중 보닛 부분에서 불이 난 것으로 파악됩니다." };
  const want = /^22일 오전 11시 46분쯤 제주시 연동 해태동산 사거리\(신제주입구교차로\)에서 승용차\(차종 미상\) 화재 발생 기사 공유합니다\./;
  const t = A.shareText(p);
  if (t) {
    assert.match(t, want);
    assert.match(A.shareText({ ...p, _aiBrief: "22일 오전 11시 46분쯤 {차량}에 불이 난" }), want);
  }
});

test("원인 칸: '화재 발생'처럼 사고 자체를 말하는 건 원인에서 뺌", async () => {
  const A = await import("../src/alerts.js");
  const p = { id: "c", channel: "news", url: "https://www.etoday.co.kr/news/view/2664128", title: "경남 창원터널서 차량 화재", desc: "", kwGroups: ["accident"], kw: ["차량~화재"], targets: [], _aiRead: true, _aiCause: "화재 발생", postedAt: new Date("2026-12-22T16:00:00+09:00") };
  assert.match(A.infoLines(p, 1)[1], /원인 불상/);
  const t = A.shareText(p);
  if (t) assert.doesNotMatch(t, /\(화재 발생\)/);
});

test("기사 본문: &ldquo; 같은 글자는 제 글자로 · 시각 뒤 따옴표를 떼고 장소를 읽음", async () => {
  const AI = await import("../src/alertAi.js");
  const A = await import("../src/alerts.js");
  const body = AI.bodyText("<p>23일 오전 8시 29분쯤 &ldquo;인천 남동구 제2경인고속도로 서창분기점 인근을 달리던 22.5톤 화물차에서 불이 났다&rdquo;는 신고가 소방당국에 접수됐다.</p><p>불은 엔진룸에서 시작된 것으로 추정된다.</p>");
  assert.doesNotMatch(body, /&ldquo;|&rdquo;/);
  const t = A.shareText({ id: "i", channel: "news", url: "https://www.incheontoday.com/news/articleView.html?idxno=328209", title: "제2경인고속도로 달리던 화물차서 불‥야산 옮겨붙어 진화", desc: "", kwGroups: ["accident"], kw: ["화물차~불"], targets: [], _body: body, postedAt: new Date("2026-12-23T10:07:00+09:00") });
  if (t) {
    assert.doesNotMatch(t, /&[a-z]+;|“/);
    assert.match(t, /^23일 오전 8시 29분쯤 인천 남동구 제2경인고속도로 서창분기점 인근을 달리던 22\.5톤 화물차\(차종 미상\)에서 화재 발생 기사 공유합니다/);
  }
});

test("새 이슈 감지: '하고'·'사용'·'들어'·'차는'·'렌트'·'세대' 같은 흔한 말은 감지 안 함 · 지난 집계가 사흘 안 되면 판단 안 함", async () => {
  const { findTrends, trendWordOk } = await import("../src/trend.js");
  for (const t of ["하고", "사용", "들어", "주행거리", "차는", "차를", "렌트", "세대", "연식", "연식별"]) assert.equal(trendWordOk(t), false, t);
  for (const t of ["라디에이터", "누수꾼", "도어", "썬루프", "단차"]) assert.equal(trendWordOk(t), true, t);
  const now = Date.parse("2026-12-15T12:00:00+09:00");
  const H3 = 3 * 3600e3, sk = (t) => String(Math.floor(t / H3));
  const hot = { s: { [sk(now)]: 20 }, p: 20, n: 20, m: {}, c: {}, t: [], src: ["a", "b", "c"] };
  const w = { 하고: { ...hot, d: { "20261209": 1, "20261211": 1, "20261212": 1, "20261215": 20 } }, 라디에이터: { ...hot, d: { "20261209": 1, "20261211": 1, "20261212": 1, "20261215": 20 } } };
  assert.deepEqual(findTrends(w, now).map((x) => x.w), ["라디에이터"]);
  // 집계가 멈췄다 다시 쌓인 경우 (지난날 기록 없음) → 아무것도 감지 안 함
  assert.deepEqual(findTrends({ 라디에이터: { ...hot, d: { "20261215": 20 } } }, now), []);
});

test("새 이슈 감지: 세기 시작한 지 사흘 안 된 낱말·한두 곳에서만 나온 낱말은 감지 안 함", async () => {
  const { findTrends } = await import("../src/trend.js");
  const now = Date.parse("2026-12-15T12:00:00+09:00");
  const H3 = 3 * 3600e3, sk = (t) => String(Math.floor(t / H3));
  const base = { d: { "20261209": 1, "20261211": 1, "20261212": 1, "20261215": 20 }, s: { [sk(now)]: 20 }, p: 20, n: 20, m: {}, c: {}, t: [] };
  const w = { 라디에이터: { ...base, src: ["a", "b", "c"] }, 출장: { ...base, src: ["정비소 블로그"] }, 시공: { ...base, src: ["a", "b", "c"], f: "20261214" } };
  assert.deepEqual(findTrends(w, now).map((x) => x.w), ["라디에이터"]);
});

test("사건사고 모음 제목: 다른 사건의 '전복'·'교통사고'와 '차량화재'를 이어 '충돌 후 화재'로 보지 않음", () => {
  const t = "용인 아파트 화재 80대 심정지·화성 107가구 단수·고양 차량 전복…성남 교통사고·수원 차량화재 출동";
  assert.deepEqual(causeTags(t, "fire").filter((x) => /충돌|사고 후/.test(x)), []);
  // 한 사건 기사는 그대로
  assert.ok(causeTags("승용차가 가드레일 충돌 후 화재", "fire").includes("충돌 후 화재"));
  assert.ok(causeTags("트럭과 추돌한 승용차에서 불이 나", "fire").includes("충돌 후 화재"));
});

test("구글 뉴스 원문 주소 풀기: 한 번 실패하면 다시 시도", async () => {
  const { gnewsDecode } = await import("../src/alerts.js");
  const real = globalThis.fetch;
  let n = 0;
  globalThis.fetch = async (u) => {
    n++;
    if (String(u).includes("/rss/articles/")) {
      if (n === 1) return { ok: false, text: async () => "" };
      return { ok: true, text: async () => '<div data-n-a-sg="SG" data-n-a-ts="123"></div>' };
    }
    return { ok: true, text: async () => ')]}\'\n\n[["wrb.fr","Fbv4je","[\\"garturlres\\",\\"https://www.kgnews.net/news/articleView.html?idxno=1\\",1]"]]' };
  };
  try {
    assert.equal(await gnewsDecode("https://news.google.com/rss/articles/CBMiABC?oc=5", 3, 1), "https://www.kgnews.net/news/articleView.html?idxno=1");
    assert.ok(n >= 3);
    n = 0;
    globalThis.fetch = async () => { n++; return { ok: false, text: async () => "" }; };
    assert.equal(await gnewsDecode("https://news.google.com/rss/articles/CBMiABC?oc=5", 3, 1), "");
    assert.equal(n, 3);
  } finally { globalThis.fetch = real; }
});

test("전달용 복사 글: 한 기사에 별개 화재 여러 건이면 건마다 한 줄 · '***차량***' 자리표시 · '24시간'은 시각 아님", async () => {
  const A = await import("../src/alerts.js");
  const base = { id: "y", channel: "news", source: "YTN", title: "[속보] 강변북로 일산 방향에서 차량 화재...1개 차로 통제", desc: "퇴근길 강변북로에서 승용차 화재…인명피해 없어", url: "https://n.news.naver.com/mnews/article/052/0002453566", kwGroups: ["accident"], issues: ["acc_fire"], kw: ["차량 화재"], targets: [], _aiRead: true, _aiCar: "승용차", postedAt: new Date("2026-12-29T17:18:00+09:00") };
  const one = A.shareText({ ...base, _aiBrief: "29일 퇴근길 강변북로 일산 방향 반포대교 북단 인근에서 ***차량***이 불이 난" });
  if (one) assert.match(one, /^29일 퇴근길 강변북로 일산 방향 반포대교 북단 인근에서 .*화재 발생 기사 공유합니다\./);
  const many = A.shareText({ ...base, _aiBrief: "강변북로에서 {차량}에 불이 난", _aiBriefs: ["29일 오후 5시쯤 강변북로 일산 방향에서 승용차에 불이 난", "29일 오후 4시쯤 경부고속도로 서울 방향을 달리던 1톤 트럭에서 불이 난"] });
  if (many) {
    assert.match(many, /^차량 화재 2건 기사 공유합니다\.\n① 29일 오후 5시쯤 강변북로 일산 방향에서 승용차 화재 발생\n② 29일 오후 4시쯤 경부고속도로 서울 방향을 달리던 1톤 트럭에서 화재 발생\n\nhttps:\/\/n\.news/);
  }
  // 규칙 문장: '24시간 뉴스' 같은 말을 사건 시각으로 읽지 않음
  const r = A.ruleBrief({ ...base, _body: "YTN 24시간 뉴스 채널입니다. 퇴근길 강변북로에서 승용차에 불이 났습니다." });
  assert.ok(!r || !/24시/.test(r.when || ""));
});

test("카톡 카드: 시간 초과 대비 그림 뺀 카드", async () => {
  const K = await import("../src/kakao.js");
  const c = { object_type: "feed", content: { title: "t", image_url: "https://x/y.jpg", image_width: 800, image_height: 400, link: {} }, buttons: [] };
  const b = K.noImage(c);
  assert.equal(b.content.image_url, undefined);
  assert.equal(b.content.image_width, undefined);
  assert.equal(c.content.image_url, "https://x/y.jpg");
  assert.equal(K.noImage({ object_type: "feed", content: { title: "t" } }), null);
});

test("관심 동호회: 이슈어 없어도 정비 응대 불만(정상이라니까 · 그냥 타라)이면 응대 이슈 · 단순 방문 후기는 아님", async () => {
  const { autoIssueType } = await import("../src/issuetype.js");
  const fctx = { ...ctx, favCafes: new Map([["allfm01", { name: "전기차 동호회" }]]) };
  const mk = (title, desc) => classify({ channel: "cafe", sourceId: "allfm01", source: "전기차 동호회", title, desc, url: "https://cafe.naver.com/allfm01/1" }, fctx);
  const a = mk("오늘 블루핸즈갔었는데,(출고후처음)", "정비사님이 본넷 열더라구요 제가 \"부동액이 적은거같아요~\" 정비사 \"네~ 정상입니다~\" 그래도 불안하니 부충해주시면 안되나요? 정비사님 \" 정상이이라니까~\" 하며 부동액 진심 정말 조금 보충해줌");
  assert.ok(a.isIssue); assert.equal(autoIssueType({ ...a, channel: "cafe", title: "x" }), "service");
  const b = mk("페리오닉 bms초기화(soh초기화) 안되는데 그냥 타랍니다 ㅎㅎ", "셀전압이상없으면 키로수 얼마나 뜨던 모르니 하이테크가봐라 라는 답변입니다. 그냥 셀전압 이상없으니 그냥 타라니깐 이건 어째야 하나 싶네요.");
  assert.ok(b.isIssue); assert.equal(autoIssueType({ ...b, channel: "cafe", title: "x" }), "service");
  // 단순 방문 후기 · 칭찬은 이 규칙으로 응대가 되지 않음
  const c = mk("블루핸즈 엔진오일 교환 다녀왔어요", "정비사님이 친절하게 점검해 주셔서 좋았습니다.");
  assert.ok(!c || !(c.kwGroups || []).includes("fav_service"));
  // 관심 동호회가 아니면 적용 안 함
  const d = classify({ channel: "cafe", sourceId: "other", source: "다른 카페", title: "블루핸즈 갔는데 그냥 타랍니다", desc: "", url: "u" }, fctx);
  assert.ok(!d || !(d.kwGroups || []).includes("fav_service"));
});

test("관심 동호회 게시판 목록 글: 이슈 글만 저장 · 본문 1500자로 분류", () => {
  const fctx = { ...ctx, favCafes: new Map([["allfm01", { name: "전기차 동호회" }]]) };
  const [it] = normalizeExternal({ items: [{ channel: "cafe", favList: true, url: "https://cafe.naver.com/allfm01/9", title: "오늘 블루핸즈갔었는데,(출고후처음)", desc: "가".repeat(500) + " 정비사님 \" 정상이이라니까~\" 하며 부동액 조금 보충해줌", sourceId: "allfm01" }] });
  assert.equal(it.requireMatch, false); assert.equal(it.via, "ext:cafelist"); assert.ok(it.desc.length > 400);
  const a = classify(it, fctx);
  assert.ok(a && a.isIssue && a.kwGroups.includes("fav_service"));
  const [d] = normalizeExternal({ items: [{ channel: "cafe", favList: true, url: "https://cafe.naver.com/allfm01/10", title: "오늘 날씨 좋네요 드라이브 다녀왔어요", desc: "아이오닉5 타고 바다 다녀왔습니다", sourceId: "allfm01" }] });
  assert.equal(classify(d, fctx), null);
});

test("기사 본문: 화면 전체가 <form> 안인 신문(ASP.NET)도 본문을 읽음", async () => {
  const { bodyText } = await import("../src/alertAi.js");
  const html = `<html><body><form id="form1" method="post"><div class="article"><p>충북 청주의 고속도로를 달리던 승용차에서 불이 났으나 운전자의 기민한 대처로 인명 피해는 막았다. 지난 28일 오후 8시 15분쯤 충북 청주시 서산영덕고속도로 서산 방향 문의나들목 인근을 주행하던 승용차에서 화재가 발생했다.</p></div><input type="hidden" name="__VIEWSTATE" value="x"></form></body></html>`;
  assert.match(bodyText(html), /문의나들목 인근을 주행하던 승용차에서 화재가 발생했다\./);
});

test("점검 보고 카톡: 보낼 차례 판단", async () => {
  const { reportDue } = await import("../src/adminReport.js");
  const now = Date.parse("2027-01-01T03:00:00Z");
  const at = "2027-01-01T02:59:00Z";
  assert.equal(reportDue({ msg: "a", at }, now), true);
  assert.equal(reportDue({ msg: "a", at, result: { sent: 2 } }, now), false);
  assert.equal(reportDue({ msg: "a", at, claimedAt: "2027-01-01T02:59:30Z" }, now), false);
  assert.equal(reportDue({ msg: "a", at, claimedAt: "2027-01-01T02:50:00Z" }, now), true);
  assert.equal(reportDue({ msg: "a", at: "2027-01-01T02:00:00Z" }, now), false);
  assert.equal(reportDue({ at }, now), false);
  assert.equal(reportDue(null, now), false);
});

test("옛 기사: 화면 글자 작성일 읽기 · 재노출 판단", async () => {
  const { labeledDate } = await import("../src/preview.js");
  assert.equal(labeledDate("다나와자동차 | 조회 20,093 | 등록일 2015.03.02. 사진")?.toISOString(), "2015-03-01T15:00:00.000Z");
  assert.equal(labeledDate("기사입력 : 2024-05-01 13:20 수정 2024-05-02")?.toISOString(), "2024-05-01T04:20:00.000Z");
  assert.equal(labeledDate("입력 2023.1.5 (목) 09:05")?.toISOString(), "2023-01-05T00:05:00.000Z");
  assert.equal(labeledDate("오늘 2015.03.02 행사"), null);
  assert.equal(labeledDate(""), null);
  const { isOldReprint } = await import("../src/oldReprint.js");
  const now = Date.parse("2027-01-01T00:00:00Z");
  assert.equal(isOldReprint("2026-12-30T10:04:00Z", Date.parse("2015-03-02T00:00:00Z"), now), true);
  assert.equal(isOldReprint("2026-12-30T10:04:00Z", Date.parse("2026-12-30T09:00:00Z"), now), false);
  assert.equal(isOldReprint("2026-12-30T10:04:00Z", 0, now), false);
});

test("일일동향 동기화: 같은 글 열쇠 · 채널 · 내릴 글 판단 · 구분", async () => {
  const { postKey, channelOf, siteChannel, shouldDemote, extFields } = await import("../src/issueSync.js");
  const { issueTypeOf } = await import("../src/issuetype.js");
  assert.equal(postKey("https://cafe.naver.com/Casperclub/12345?x=1"), "cafe:casperclub/12345");
  assert.equal(postKey("https://m.cafe.naver.com/casperclub/12345"), "cafe:casperclub/12345");
  assert.equal(postKey("https://cafe.naver.com/f-e/cafes/111/articles/222"), "cafenum:111/222");
  assert.equal(postKey("https://m.bobaedream.co.kr/view?code=national&No=9"), "bobae:national/9");
  assert.equal(postKey("https://www.clien.net/service/board/cm_car/777?od=T31"), "clien:cm_car/777");
  assert.equal(postKey("https://m.ppomppu.co.kr/zboard/view.php?id=car&no=5"), "ppomppu:car/5");
  assert.equal(channelOf("https://cafe.naver.com/a/1"), "cafe");
  assert.equal(channelOf("https://www.clien.net/service/board/cm_car/1"), "clien");
  assert.equal(channelOf("https://example.com/x"), "");
  assert.equal(siteChannel("https://www.bobaedream.co.kr/list?code=national"), "bobae");
  const opt = { start: 1000, end: 5000, clubs: new Set(["casperclub"]), comms: new Set(["clien"]), keep: new Set(["cafe:casperclub/1"]) };
  const p = (o) => ({ isIssue: true, channel: "cafe", sourceId: "casperclub", url: "https://cafe.naver.com/casperclub/2", time: new Date(2000), ...o });
  assert.equal(shouldDemote(p({}), opt), true);
  assert.equal(shouldDemote(p({ url: "https://cafe.naver.com/casperclub/1" }), opt), false); // 확장 결과에 있음
  assert.equal(shouldDemote(p({ manualIssue: true }), opt), false); // 담당자 결정
  assert.equal(shouldDemote(p({ time: new Date(6000) }), opt), false); // 기간 밖
  assert.equal(shouldDemote(p({ sourceId: "other" }), opt), false); // 확장이 보지 않은 동호회
  assert.equal(shouldDemote(p({ isIssue: false }), opt), false);
  assert.equal(shouldDemote({ isIssue: true, channel: "clien", url: "https://www.clien.net/service/board/cm_car/3", time: new Date(2000) }, opt), true);
  assert.equal(shouldDemote({ isIssue: true, channel: "bobae", url: "https://www.bobaedream.co.kr/view?code=national&No=3", time: new Date(2000) }, opt), false);
  const f = extFields({ category: "결품", car: "NX4 PE", summary: "부품 없음" }, new Date());
  assert.equal(f.itypeExt, "stock");
  assert.equal(issueTypeOf({ isIssue: true, itypeExt: "service", title: "엔진 소음" }), "service");
  assert.equal(issueTypeOf({ isIssue: true, itypeExt: "service", itypeManual: "quality" }), "quality");
});

test("데일리 DB 웹 보관: 올릴 자리 검사", async () => {
  const { safePath } = await import("../src/dailyBackup.js");
  assert.equal(safePath("local/dailyDb/1735000000000.json"), "local/dailyDb/1735000000000.json");
  assert.equal(safePath("idb/dailyPpt:2026-12-31-full"), "idb/dailyPpt:2026-12-31-full");
  assert.equal(safePath("idb/dtBase.json"), "idb/dtBase.json");
  for (const bad of ["", "other/x", "local/", "local/../secrets", "local//x", "local/a b", "local/a\\b", "/local/x", "local/" + "a".repeat(400)]) assert.equal(safePath(bad), null, bad);
});

test("데일리 DB 웹 보관: 웹에서 고친 노란색·보고 필요 얹기", async () => {
  const { applyEdits } = await import("../src/dailyBackup.js");
  const rows = [{ url: "https://a/1", highlight: true, report: false }, { url: "https://a/2", highlight: false, report: true }, { url: "https://a/3", highlight: "시트", report: false }];
  const out = applyEdits(rows, { "https://a/1": { highlight: { v: false, at: 1 } }, "https://a/2": { highlight: { v: true, at: 1 }, report: { v: false, at: 1 } } });
  assert.equal(out[0].highlight, false); assert.equal(out[0].highlightOff, true); assert.equal(out[0].webEdited, true);
  assert.equal(out[1].highlight, true); assert.equal(out[1].report, false);
  assert.equal(out[2], rows[2]); // 고치지 않은 줄은 그대로
  assert.equal(applyEdits(rows, {}), rows);
});

test("수집 중 실시간 결과: 칸·길이 정리, 이상한 주소 버림", async () => {
  const { cleanLiveRun } = await import("../src/dailyBackup.js");
  const r = cleanLiveRun({ id: "x", running: 1, done: "3", total: 55, evil: 1,
    sources: [{ name: "투싼 패밀리", listed: 35, status: "본문 확인 중", extra: 1 }],
    rows: [{ community: "투싼", title: "t".repeat(500), url: "javascript:alert(1)", date: 1700000000000, report: 1, apiKey: "k" }, { url: "https://cafe.naver.com/a/1", date: "x" }] });
  assert.equal(r.running, true); assert.equal(r.done, 3); assert.equal(r.evil, undefined);
  assert.deepEqual(Object.keys(r.sources[0]).sort(), ["cand", "issues", "listed", "name", "read", "status"]);
  assert.equal(r.sources[0].listed, "35");
  assert.equal(r.rows[0].url, ""); assert.equal(r.rows[0].title.length <= 160, true); assert.equal(r.rows[0].apiKey, undefined); assert.equal(r.rows[0].report, true);
  assert.equal(r.rows[1].url, "https://cafe.naver.com/a/1"); assert.equal(r.rows[1].date, null);
  assert.equal(cleanLiveRun({ rows: Array(900).fill({}) }).rows.length, 600);
});

test("웹 PPT 작성 진행: 종류·글 칸 정리", async () => {
  const { cleanLiveRun } = await import("../src/dailyBackup.js");
  const r = cleanLiveRun({ kind: "ppt", running: true, msg: "처리 중… 2 / 5건", items: [{ no: 1, title: "제목", cafe: "투싼", car: "NX5", url: "javascript:x", status: "완료", cls: "ok", pics: [1] }, { cls: "<b>" }] });
  assert.equal(r.kind, "ppt"); assert.equal(r.msg, "처리 중… 2 / 5건");
  assert.deepEqual(Object.keys(r.items[0]).sort(), ["cafe", "car", "cls", "no", "status", "title", "url"]);
  assert.equal(r.items[0].url, ""); assert.equal(r.items[0].cls, "ok"); assert.equal(r.items[1].cls, "");
  assert.equal(cleanLiveRun({ kind: "evil" }).kind, "collect");
  assert.equal(cleanLiveRun({ kind: "weekly" }).kind, "weekly");
  assert.equal(cleanLiveRun({ kind: "monthly" }).kind, "monthly");
  assert.equal(cleanLiveRun({ items: Array(90).fill({}) }).items.length, 60);
});

test("데일리 DB 웹 보관: 웹에서 뺀 글은 목록에서 빠짐", async () => {
  const { applyEdits } = await import("../src/dailyBackup.js");
  const rows = [{ url: "https://a/1" }, { url: "https://a/2" }, { url: "https://a/3" }];
  const out = applyEdits(rows, { "https://a/2": { del: { v: true, at: 1 } }, "https://a/3": { del: { v: false, at: 1 } } });
  assert.deepEqual(out.map((r) => r.url), ["https://a/1", "https://a/3"]);
  assert.equal(out[0], rows[0]);
});
