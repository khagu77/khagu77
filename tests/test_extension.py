"""크롬 확장프로그램 통합 테스트.

실제 네이버/유튜브 대신 가짜 응답(route)을 넣고, 확장 화면에서 수집 → 엑셀 다운로드까지 확인한다.
확장 로딩에는 headless-shell 이 아닌 일반 Chromium 이 필요하므로 CHROMIUM_PATH 가 없으면 건너뛴다.
"""
import base64
import json
import os
import re
import ssl
import subprocess
import threading
from datetime import date, datetime
from zoneinfo import ZoneInfo
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import pytest
from openpyxl import load_workbook
from playwright.sync_api import sync_playwright

EXT_DIR = Path(__file__).resolve().parent.parent / "chrome-extension"
CHROMIUM = os.environ.get("CHROMIUM_PATH")
NAVER_LOGIN = [{"name": "NID_AUT", "value": "test", "domain": ".naver.com", "path": "/", "secure": True}]
pytestmark = pytest.mark.skipif(not CHROMIUM, reason="CHROMIUM_PATH 미설정")

# 카페 게시글 화면 흉내: 댓글 2페이지, 2페이지 버튼을 누르면 목록이 바뀐다.
CAFE_PAGES = {
    1: [("c10", False, "철수", "첫 댓글", "2023.11.15. 07:13"), ("c11", True, "영희", "답글", "2023.11.15. 07:15")],
    2: [("c12", False, "민수", "둘째 페이지", "2023.11.15. 07:16"), ("c13", False, "", "삭제된 댓글입니다.", "")],
}



def take(page, sel, timeout=240000):
    """엑셀은 저절로 받지 않고, 준비되면 반짝이는(.ready) 받기 버튼을 눌러 받는다."""
    if sel == "#getList":  # 게시물 엑셀: 만들다 오류가 나면 바로 알려 줌
        for _ in range(int(timeout / 200)):
            t = page.inner_text("#saveInfo")
            if page.locator(f"{sel}.ready").count() or "만들지 못했습니다" in t or "바로 저장했습니다" in t:
                break
            page.wait_for_timeout(200)
        assert "만들지 못했습니다" not in page.inner_text("#saveInfo"), page.inner_text("#saveInfo")
    # 저장 폴더를 안 골랐으면 엑셀을 만들자마자 바로 다운로드됨 → 그때는 누르지 않음
    info = "#saveInfo" if sel == "#getList" else "#saveWhere"
    for _ in range(int(timeout / 200)):
        if page.locator(f"{sel}.ready").count() or "바로 저장했습니다" in page.inner_text(info):
            break
        page.wait_for_timeout(200)
    if "바로 저장했습니다" in page.inner_text(info):
        return
    page.locator(f"{sel}.ready").wait_for(timeout=timeout)
    page.click(sel, force=True)  # 반짝이며 움직이는 버튼이라 움직임과 상관없이 누름


def seoul_today() -> date:
    """브라우저를 Asia/Seoul 로 띄우므로 파일 이름 날짜도 서울 기준."""
    return datetime.now(ZoneInfo("Asia/Seoul")).date()

def cafe_html(canonical, extra=""):
    pages = {
        n: "".join(
            f'<li id="{cid}" class="CommentItem{" CommentItem--reply" if reply else ""}">'
            f'<a class="comment_nickname">{nick}</a><span class="text_comment">{text}</span>'
            f'<span class="comment_info_date">{date}</span>'
            + ('<p class="comment_deleted"></p>' if not nick else "")
            + "</li>"
            for cid, reply, nick, text, date in items
        )
        for n, items in CAFE_PAGES.items()
    }
    return (
        (f'<html><head><meta property="og:url" content="{canonical}"></head><body>' if canonical else "<html><body>")
        + extra + '<h3 class="title_text">카페 글 제목</h3>'
        '<div class="CommentBox"><ul id="list"></ul><div class="ArticlePaginate">'
        '<button aria-pressed="true">1</button><button>2</button></div></div>'
        f"<script>const pages = {json.dumps(pages, ensure_ascii=False)};"
        "const btns = document.querySelectorAll('.ArticlePaginate button');"
        "function show(n){ setTimeout(() => { document.getElementById('list').innerHTML = pages[n];"
        " btns.forEach(b => b.setAttribute('aria-pressed', b.textContent == n)); }, 300); }"
        "btns.forEach(b => b.addEventListener('click', () => show(b.textContent)));"
        "document.getElementById('list').innerHTML = pages[1];</script></body></html>"
    )


def yt_payload(cid, name, text, likes="3", replies="0"):
    return {"payload": {"commentEntityPayload": {
        "properties": {"commentId": cid, "content": {"content": text}, "publishedTime": "1일 전"},
        "author": {"displayName": name, "channelId": "UC_" + name},
        "toolbar": {"likeCountNotliked": likes, "replyCount": replies},
    }}}


YT_HTML = (
    '<html><script>ytcfg.set({"INNERTUBE_API_KEY":"KEY","INNERTUBE_CLIENT_VERSION":"2.0"});</script>'
    '<script>var ytInitialPlayerResponse = {"videoDetails":{"title":"테스트 영상 {괄호}","author":"채널A"}};</script>'
    '<script>var ytInitialData = ' + json.dumps({"contents": {"twoColumnWatchNextResults": {"results": {"results": {"contents": [
        {"itemSectionRenderer": {"sectionIdentifier": "comment-item-section", "contents": [
            {"continuationItemRenderer": {"continuationEndpoint": {"continuationCommand": {"token": "TOP1"}}}}]}}]}}}}})
    + ';</script></html>'
)

YT_PAGES = {
    "TOP1": {
        "onResponseReceivedEndpoints": [{"reloadContinuationItemsCommand": {"continuationItems": [
            {"commentsHeaderRenderer": {"sortMenu": {"sortFilterSubMenuRenderer": {"subMenuItems": [
                {"serviceEndpoint": {"continuationCommand": {"token": "SORT_NEW"}}}]}}}},
            {"commentThreadRenderer": {"commentViewModel": {}, "replies": {"commentRepliesRenderer": {"contents": [
                {"continuationItemRenderer": {"continuationEndpoint": {"continuationCommand": {"token": "REP_A"}}}}]}}}},
            {"commentThreadRenderer": {"commentViewModel": {}}},
            {"continuationItemRenderer": {"continuationEndpoint": {"continuationCommand": {"token": "TOP2"}}}},
        ]}}],
        "frameworkUpdates": {"entityBatchUpdate": {"mutations": [
            yt_payload("A", "앨리스", "좋아요", replies="1"), yt_payload("B", "밥", "멋져요")]}},
    },
    "REP_A": {"frameworkUpdates": {"entityBatchUpdate": {"mutations": [yt_payload("A.r1", "찰리", "답글이에요")]}}},
    "TOP2": {"frameworkUpdates": {"entityBatchUpdate": {"mutations": [yt_payload("C", "데이브", "마지막", likes="1.2천")]}}},
}


def make_template(path: Path):
    """사용자 raw data 파일과 같은 구조의 가짜 양식."""
    from openpyxl import Workbook
    from openpyxl.styles import Alignment, Font

    wb = Workbook()
    wb.remove(wb.active)
    headers = ["연번", "채널", "작성일", "댓글", "url"]
    press = wb.create_sheet("언론")
    press.append(headers)
    press.append([1, "언론", "2026.03.14. 06:48", "언론 댓글", "https://n.news.naver.com/a"])
    cafe = wb.create_sheet("동호회")
    cafe.append(headers)
    cafe.append([1, "동호회", "2026.03.14. 10:42", "예전 댓글", "https://cafe.naver.com/old/1"])
    cafe.append([2, "동호회", "2023.11.15. 07:13", "첫 댓글", "https://cafe.naver.com/mycafe/789"])  # 중복
    cafe.cell(row=2, column=5).hyperlink = "https://cafe.naver.com/old/1"
    for c in range(1, 6):
        cafe.cell(row=3, column=c).font = Font(name="맑은 고딕", size=10)
    # 사용자 파일처럼: '채널' 칸의 셀 글꼴은 Helvetica Neue 인데 '동호회' 글자에만 현대산스 글꼴을 직접 줌
    from openpyxl.cell.rich_text import CellRichText, TextBlock
    from openpyxl.cell.text import InlineFont

    cafe.cell(row=3, column=2).font = Font(name="Helvetica Neue", size=10)
    cafe.cell(row=3, column=2).value = CellRichText(TextBlock(InlineFont(rFont="현대산스 Text Medium", sz=10), "동호회"))
    cafe.cell(row=3, column=4).alignment = Alignment(wrap_text=True)
    cafe.row_dimensions[3].height = 20
    cafe.freeze_panes = "A2"
    yt = wb.create_sheet("유튜브")
    yt.append(headers)
    yt.append([1, "유튜브", "6개월 전", "남겨둘 영상 댓글", "https://www.youtube.com/watch?v=keepkeepkee"])
    yt.append([2, "유튜브", "6개월 전", "다시 수집될 영상의 옛 댓글", "https://www.youtube.com/watch?v=abcdefghijk"])
    yt.append([3, "유튜브", "1년 전", "오늘 목록에 없는 영상", "https://www.youtube.com/watch?v=goneoldvid1"])
    car = wb.create_sheet("자동차 커뮤니티")
    car.append(headers)
    car.append([1, "뽐뿌", "2026.03.14", "커뮤니티 댓글", "https://www.ppomppu.co.kr/x"])
    wb.save(path)


def start_fake_cafe(tmp_path: Path):
    """확장이 새 탭으로 여는 카페 글은 Playwright route 로 가로챌 수 없어서,
    cafe.naver.com 을 로컬 HTTPS 서버로 돌려 가짜 게시글 화면을 보여준다."""
    cert, key = tmp_path / "cert.pem", tmp_path / "key.pem"
    subprocess.run(
        ["openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1", "-subj", "/CN=cafe.naver.com",
         "-keyout", str(key), "-out", str(cert)],
        check=True, capture_output=True,
    )

    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            requests.append(self.path)
            if self.headers.get("Host", "").startswith("naver.me"):  # 짧은 주소 → 새 카페 화면 주소로 넘김
                self.send_response(302)
                self.send_header("Location", NAVER_ME[self.path])
                self.end_headers()
                return
            lx3 = lx3_page(self.path)
            if lx3 is not None:
                body = lx3.encode()
            else:
                canonical = "https://cafe.naver.com/testcafe/456" if "/456" in self.path else "https://cafe.naver.com/mycafe/789"
                body = cafe_html(canonical).encode()
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, *args):
            pass

    requests = []
    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    tls = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    tls.load_cert_chain(cert, key)
    server.socket = tls.wrap_socket(server.socket, server_side=True)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    server.requests = requests
    return server


def run_extension(tmp_path: Path, urls, template=None, fail_video=None):
    requested_tokens = []
    server = start_fake_cafe(tmp_path)
    with sync_playwright() as p:
        ctx = p.chromium.launch_persistent_context(
            str(tmp_path / "profile"),
            executable_path=CHROMIUM,
            headless=True,
            timezone_id="Asia/Seoul",
            args=[
                f"--disable-extensions-except={EXT_DIR}",
                f"--load-extension={EXT_DIR}",
                f"--host-resolver-rules=MAP cafe.naver.com 127.0.0.1:{server.server_address[1]}",
                "--no-proxy-server",
                "--ignore-certificate-errors",
            ],
            accept_downloads=True,
        )

        naver_api_calls = []

        def naver_api(route):
            naver_api_calls.append(route.request.url)
            route.fulfill(status=500, body="")

        def youtube(route):
            if "/youtubei/v1/next" in route.request.url:
                token = json.loads(route.request.post_data)["continuation"]
                requested_tokens.append(token)
                route.fulfill(status=200, content_type="application/json", body=json.dumps(YT_PAGES.get(token, {})))
            elif fail_video and fail_video in route.request.url:
                route.fulfill(status=404, body="")
            else:
                route.fulfill(status=200, content_type="text/html", body=YT_HTML)

        ctx.route("https://apis.naver.com/**", naver_api)
        ctx.route("https://www.youtube.com/**", youtube)

        ctx.add_cookies(NAVER_LOGIN)  # 네이버 로그인된 상태 (로그인이 풀려 있으면 수집을 시작하지 않음)
        sw = ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event("serviceworker")
        ext_id = sw.url.split("/")[2]
        page = ctx.new_page()
        page.goto(f"chrome-extension://{ext_id}/app.html")
        dialogs = []
        page.on("dialog", lambda d: (dialogs.append(d.message), d.accept()))
        if template:
            page.set_input_files("#templateFile", str(template))
            page.locator("#templateInfo", has_text="✔").wait_for()
        page.fill("#urls", "\n".join(urls))
        page.click("#start")
        with page.expect_download(timeout=120000) as dl:
            take(page, "#download")  # 준비되면 반짝이는 받기 버튼을 눌러 받음
        path = tmp_path / dl.value.suggested_filename
        dl.value.save_as(path)
        page.locator("#summary", has_text="준비 완료").wait_for()
        summary = page.inner_text("#summary")
        ctx.close()
    server.shutdown()
    # 기존 파일 없이 시작하면 먼저 묻는다
    assert any("기존 raw data 엑셀 파일을 고르지 않았고" in m for m in dialogs) == (template is None), dialogs
    assert naver_api_calls == []  # 네이버 API 는 한 번도 직접 부르지 않는다
    return path, summary, requested_tokens


URLS = [
    "https://cafe.naver.com/ca-fe/cafes/123/articles/456",
    "https://cafe.naver.com/mycafe/789",
    "https://youtu.be/abcdefghijk",
]


def test_blank_output(tmp_path: Path):
    path, summary, tokens = run_extension(tmp_path, URLS)
    assert path.name == f"{seoul_today():%Y%m%d}_raw_data.xlsx"
    assert "SORT_NEW" not in tokens
    wb = load_workbook(path)
    assert wb.sheetnames == ["언론", "동호회", "유튜브", "자동차 커뮤니티"]
    assert list(wb["언론"].values) == [("연번", "채널", "작성일", "댓글", "url")]

    cafe = list(wb["동호회"].values)
    assert cafe[1] == (1, "동호회", "2023.11.15. 07:13", "첫 댓글", "https://cafe.naver.com/testcafe/456")
    assert [r[0] for r in cafe[1:]] == [1, 2, 3, 4, 5, 6]
    assert cafe[4][4] == "https://cafe.naver.com/mycafe/789"

    yt = list(wb["유튜브"].values)
    assert [r[3] for r in yt[1:]] == ["좋아요", "답글이에요", "멋져요", "마지막"]
    assert yt[1] == (1, "유튜브", "1일 전", "좋아요", "https://www.youtube.com/watch?v=abcdefghijk")


def test_continue_template(tmp_path: Path):
    tpl = tmp_path / "20261008_현대차_raw_data_정리.xlsx"
    make_template(tpl)
    urls = URLS + ["https://www.youtube.com/watch?v=keepkeepkee"]
    path, summary, _ = run_extension(tmp_path, urls, template=tpl, fail_video="keepkeepkee")
    assert path.name == f"{seoul_today():%Y%m%d}_현대차_raw_data_정리.xlsx"
    assert "동호회 5개 추가(연번 3~7)" in summary and "이미 있던 댓글 1개 제외" in summary
    assert "삭제된 댓글" not in str(list(load_workbook(path)["동호회"].values))

    wb = load_workbook(path)
    assert wb.sheetnames == ["언론", "동호회", "유튜브", "자동차 커뮤니티"]
    assert list(wb["언론"].values)[1] == (1, "언론", "2026.03.14. 06:48", "언론 댓글", "https://n.news.naver.com/a")
    assert list(wb["자동차 커뮤니티"].values)[1][3] == "커뮤니티 댓글"

    cafe_ws = wb["동호회"]
    cafe = list(cafe_ws.values)
    assert [r[0] for r in cafe[1:]] == [1, 2, 3, 4, 5, 6, 7]
    assert cafe[3] == (3, "동호회", "2023.11.15. 07:13", "첫 댓글", "https://cafe.naver.com/testcafe/456")
    # mycafe/789 의 '첫 댓글'은 파일에 이미 있으므로 다시 넣지 않음
    assert [(r[3], r[4]) for r in cafe[6:]] == [
        ("답글", "https://cafe.naver.com/mycafe/789"), ("둘째 페이지", "https://cafe.naver.com/mycafe/789")]
    assert cafe_ws.cell(row=4, column=1).font.name == "맑은 고딕"  # 마지막 행 서식 따라감
    rich = load_workbook(path, rich_text=True)["동호회"]
    for r in range(4, 8):  # 새 행의 '동호회' 글자도 마지막 행처럼 현대산스 글꼴
        v = rich.cell(row=r, column=2).value
        assert str(v) == "동호회" and v[0].font.rFont == "현대산스 Text Medium", (r, v)
    assert cafe_ws.cell(row=4, column=4).alignment.wrap_text
    assert cafe_ws.row_dimensions[4].height == 20
    assert cafe_ws.cell(row=2, column=5).hyperlink.target == "https://cafe.naver.com/old/1"
    assert cafe_ws.freeze_panes == "A2"

    yt = list(wb["유튜브"].values)
    # 오늘 입력한 영상만 남는다: 수집한 영상은 새 댓글, 수집 실패한 영상(keepkeepkee)은 기존 행 유지,
    # 오늘 목록에 없는 영상(goneoldvid1)은 빠진다.
    assert [r[3] for r in yt[1:]] == ["좋아요", "답글이에요", "멋져요", "마지막", "남겨둘 영상 댓글"]
    assert [r[0] for r in yt[1:]] == [1, 2, 3, 4, 5]
    assert "수집 실패한 유튜브 영상 1개는 기존 댓글 유지" in summary


# ---------------------------------------------------------------------------
# LX3 팰리세이드 전동 시트 관련: 카페 검색 → 기간·관련 글 추리기 → 엑셀 → 댓글 수집으로 넘기기
# ---------------------------------------------------------------------------

LX3_CAFES = {"111": ("AA 동호회", "aacafe"), "222": ("BB 오너스 - 비비", "bbcafe")}
# 검색 결과 (카페, 페이지) → [(글번호, 제목, 목록 날짜)]
LX3_SEARCH = {
    ("111", 1): [
        ("1001", "팰리세이드 전동시트 끼임 사고 무섭네요", "2026.10.12. 09:30"),
        ("1002", "카시트 추천 부탁드려요", "2026.10.12. 08:00"),
        ("1003", "2열 시트 폴딩 오류", "2026.10.11."),
        ("1004", "시트 리콜 언제 하나요", "2026.10.11."),
        ("1005", "오늘 오후 시트 리콜 글", "2026.10.12. 13:00"),
        ("1010", "카시트 질문", "2026.10.11."),  # 관련 없는 글(체크 해제) · 날짜만 보임 → 열지 않고 두었다가 직접 체크하면 확인 → 오전 글이라 뺌
    ],
    ("111", 2): [("1006", "전동 시트 사망 사고 기사", "2026.10.11. 12:30"), ("1007", "옛날 시트 글", "2026.10.10.")],
    ("111", 3): [("1008", "더 옛날 시트 글", "2026.10.09.")],
    # 카페 검색은 날짜순이 아닐 수 있어, 기간 전 글뿐인 쪽이 3번 연달아(3·4·5쪽) 나와야 멈춤
    ("111", 4): [("1011", "작년 시트 글", "2025.10.09.")],
    ("111", 5): [("1012", "재작년 시트 글", "2024.10.09.")],
    ("222", 1): [("20001", "아이오닉9 전동시트 리콜 공지", "2026.10.11.")],
}
# 게시글 화면의 정확한 작성 시간
LX3_TIMES = {"1010": "2026.10.11. 10:00", "1003": "2026.10.11. 15:22", "1004": "2026.10.11. 08:00", "20001": "2026.10.11. 18:05", "1001": "2026.10.12. 09:30"}
NAVER_ME = {"/xSBkYEbW": "https://cafe.naver.com/f-e/cafes/111/articles/1001"}


def lx3_page(path):
    """새 카페 화면(f-e) 흉내: 검색 결과는 화면이 뜬 뒤 스크립트로 그린다. 해당 없는 주소면 None."""
    import re
    from urllib.parse import parse_qs, urlparse

    u = urlparse(path)
    m = re.match(r"/f-e/cafes/(\d+)/menus/0$", u.path)
    if m:
        cafe = m.group(1)
        qs = parse_qs(u.query)
        assert qs.get("q") == ["시트"], qs
        page = int(qs.get("page", ["1"])[0])
        name, slug = LX3_CAFES[cafe]
        rows = LX3_SEARCH.get((cafe, page), [])
        if cafe == "222":  # 링크 없이 글번호가 보이는 표 모양(전체글보기 목록)
            html = "".join(f"<tr><td>{aid}</td><td><span class='article_title'>{title}</span></td><td>글쓴이</td><td class='td_date'>{date}</td><td>53</td></tr>"
                           for aid, title, date in rows)
            html = f"<table>{html}</table>" if html else '<p class="empty">검색 결과가 없습니다.</p>'
        elif page == 2:  # <a href> 없이 data-* 로 글을 여는 모양
            html = "".join(f'<div class="article-item" data-article-id="{aid}"><span class="tit">{title}</span><span class="date">{date}</span></div>'
                           for aid, title, date in rows)
        else:
          html = "".join(
            f'<li class="article-item"><a class="article_title" href="/f-e/cafes/{cafe}/articles/{aid}?referrerAllArticles=false">'
            f'<strong>{title}</strong></a> <a class="cmt" href="/f-e/cafes/{cafe}/articles/{aid}?commentFocus=true">[3]</a>'
            f'<div class="item_preview"><a href="/f-e/cafes/{cafe}/articles/{aid}">미리보기 내용 시트 이야기</a></div>'
            f'<span class="nickname">글쓴이</span><span class="date">{date}</span></li>'
            for aid, title, date in rows
          ) or '<p class="empty">검색 결과가 없습니다.</p>'
        home = f'<a class="cafe_name" href="https://cafe.naver.com/{slug}">{name}</a>' if cafe == "111" else ""
        return (
            f"<html><head><title>전체글보기,{name} : 네이버 카페</title></head><body>{home}<ul id='list'><p>검색 결과가 없습니다.</p></ul>"
            # 실제 화면처럼 처음엔 '결과 없음'이 잠깐 보였다가 목록이 늦게 그려진다
            # 새 카페 화면처럼: 보이는 탭에서만(화면 그리기·보이는지 확인이 돌 때만) 목록을 그린다
            "<div id='sentinel'></div><script>window.__visible = [document.visibilityState];"
            "function render(){ requestAnimationFrame(() => { document.getElementById('list').innerHTML = "
            f"{json.dumps(html, ensure_ascii=False)}; }}); }}"
            f"function go(){{ if (document.hidden) return setTimeout(go, 300);"
            " new IntersectionObserver((es, io) => { if (es.some(e => e.isIntersecting)) { io.disconnect(); render(); } })"
            ".observe(document.getElementById('sentinel')); }"
            f"setTimeout(go, {6000 if page == 1 else 400});</script>"
            "</body></html>"
        )
    m = re.match(r"/f-e/cafes/(\d+)/articles/(\d+)$", u.path)
    if m:
        cafe, aid = m.groups()
        name, slug = LX3_CAFES[cafe]
        canonical = f"https://cafe.naver.com/{slug}/{aid}" if cafe == "222" else ""  # 111 은 화면에 영문 주소 단서 없음
        return cafe_html(canonical, f'<div class="article_info"><span class="date">{LX3_TIMES.get(aid, "")}</span></div>')
    return None


def make_buzz_file(path: Path):
    """사용자 '채널별 버즈량 현황' 파일과 같은 구조: 3행 머리글, B~G 열, 이미 있는 글 하나."""
    from datetime import datetime as dt

    from openpyxl import Workbook
    from openpyxl.styles import Alignment, Border, Font, Side

    wb = Workbook()
    ws = wb.active
    ws.title = "채널별 버즈량 현황"
    for c, h in zip("BCDEFG", ["순번", "채널", "매체명", "게시일", "제목", "URL"]):
        ws[f"{c}3"] = h
        ws[f"{c}3"].font = Font(name="맑은 고딕", bold=True)
    thin = Side(style="thin")
    ws.append([])
    ws["B4"], ws["C4"], ws["D4"], ws["E4"], ws["F4"], ws["G4"] = 1, "언론", "연합뉴스", dt(2026, 3, 14, 7, 59), "기사", "https://n.news.naver.com/x"
    ws["B5"], ws["C5"], ws["D5"], ws["E5"], ws["F5"], ws["G5"] = 2, "동호회", "AA 동호회", dt(2026, 10, 12), "이미 있는 글", "https://cafe.naver.com/f-e/cafes/111/articles/1001"
    for c in "BCDEFG":
        ws[f"{c}5"].font = Font(name="맑은 고딕", size=11)
        ws[f"{c}5"].border = Border(left=thin, right=thin, top=thin, bottom=thin)
    ws["E5"].number_format = "yyyy-mm-dd"
    ws["B5"].alignment = Alignment(horizontal="center")
    ws["G5"].hyperlink = "https://cafe.naver.com/f-e/cafes/111/articles/1001"
    ws.freeze_panes = "A4"
    wb.save(path)


def test_lx3(tmp_path: Path):
    server = start_fake_cafe(tmp_path)
    port = server.server_address[1]
    with sync_playwright() as p:
        ctx = p.chromium.launch_persistent_context(
            str(tmp_path / "profile"),
            executable_path=CHROMIUM,
            headless=True,
            timezone_id="Asia/Seoul",
            args=[
                f"--disable-extensions-except={EXT_DIR}",
                f"--load-extension={EXT_DIR}",
                f"--host-resolver-rules=MAP cafe.naver.com 127.0.0.1:{port}, MAP naver.me 127.0.0.1:{port}",
                "--no-proxy-server",
                "--ignore-certificate-errors",
            ],
            accept_downloads=True,
        )
        naver_api = []
        ctx.route("https://apis.naver.com/**", lambda route: (naver_api.append(route.request.url), route.fulfill(status=500, body="")))
        ctx.route("https://www.youtube.com/**", lambda route: route.fulfill(
            status=200, content_type="application/json" if "/youtubei/" in route.request.url else "text/html",
            body=json.dumps(YT_PAGES.get(json.loads(route.request.post_data or "{}").get("continuation"), {}))
            if "/youtubei/" in route.request.url else YT_HTML))
        # 실제 크롬의 뒤쪽 탭 흉내 (진단 파일로 확인: 탭이 hidden 이면 새 카페 화면은 글 목록을 그리지 않음):
        # 카페 화면은 '보이지 않음' 상태이고 화면 그리기(requestAnimationFrame)·보이는지 확인(IntersectionObserver)이 멈춘다
        ctx.add_init_script("""if (location.hostname === 'cafe.naver.com') {
          Object.defineProperty(Document.prototype, 'hidden', { get: () => true, configurable: true });
          Object.defineProperty(Document.prototype, 'visibilityState', { get: () => 'hidden', configurable: true });
          window.requestAnimationFrame = () => 0;
          window.IntersectionObserver = class { observe() {} disconnect() {} unobserve() {} };
        }""")
        ctx.add_cookies(NAVER_LOGIN)  # 네이버 로그인된 상태 (로그인이 풀려 있으면 수집을 시작하지 않음)
        sw = ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event("serviceworker")
        ext = f"chrome-extension://{sw.url.split('/')[2]}"
        page = ctx.new_page()
        page.goto(f"{ext}/lx3.html")
        page.on("dialog", lambda d: d.accept())

        # 제목·메뉴, 기본 시간: 직전 근무일 오전 11:30 ~ 당일 오전 11:30
        assert page.inner_text("h1") == "팰리세이드(LX3) 전동 시트 관련 언론·카페·유튜브·자동차 커뮤니티 게시물 및 댓글 수집기"
        now = datetime.now(ZoneInfo("Asia/Seoul"))
        assert page.input_value("#to") == now.strftime("%Y-%m-%dT11:30")
        assert "직전 근무일 오전 11:30 ~ 오늘 오전 11:30" in page.inner_text("#baseText")
        # 시작: 직전 근무일 오전 11:30 (주말·공휴일·대체공휴일 건너뜀)
        cases = {  # 오늘 → 시작
            "2026-10-14": "2026-10-13",  # 평일: 전날
            "2026-10-19": "2026-10-16",  # 월요일: 금요일
            "2026-10-06": "2026-10-02",  # 개천절(토)·일·대체공휴일(월) 다음 날: 금요일
            "2026-09-28": "2026-09-23",  # 추석 연휴(목~토)·일요일 다음 날: 연휴 전 수요일
            "2027-02-09": "2027-02-04",  # 설 연휴(금~일)·대체공휴일(월) 다음 날: 목요일
        }
        for today, start in cases.items():
            got = page.evaluate("(d) => { const r = defaultRange(new Date(d + 'T09:00')); return [ymd(r.from), toLocalInput(r.from).slice(11), ymd(r.to), toLocalInput(r.to).slice(11)]; }", today)
            assert got == [start, "11:30", today, "11:30"], (today, got)
        page.evaluate("document.getElementById('holidays').value = '2026-10-13'")  # 추가 휴일(회사 휴무)
        assert page.evaluate("ymd(defaultRange(new Date('2026-10-14T09:00')).from)") == "2026-10-12"
        page.evaluate("document.getElementById('holidays').value = ''")
        assert page.input_value("#from") == page.evaluate("toLocalInput(defaultRange().from)")
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.fill("#from", "2026-01-01T09:00")
        page.click("#resetRange")  # '기본 시간으로' 버튼 (클릭 정보가 시각 자리에 넘어가 오류 나던 문제)
        assert page.input_value("#from") == page.evaluate("toLocalInput(defaultRange().from)") and not errors, errors
        assert "기본 시간:" in page.inner_text("#rangeInfo") and "오전 11:30" in page.inner_text("#rangeInfo")
        # 시각을 바꾸고 '이 시각을 기본으로 저장' → 다시 열어도 그 시각이 기본 (날짜 규칙은 그대로)
        page.fill("#from", "2026-01-05T09:00")
        page.fill("#to", "2026-01-06T10:15")
        page.click("#saveRange")
        assert "기본 시각을 저장했습니다 (시작 오전 9시 · 끝 오전 10:15)" in page.inner_text("#rangeInfo")
        page.reload()
        assert page.input_value("#to") == now.strftime("%Y-%m-%dT10:15")
        assert page.input_value("#from").endswith("T09:00")
        assert page.evaluate("toLocalInput(defaultRange(new Date('2026-10-19T09:00')).from)") == "2026-10-16T09:00"
        assert "직전 근무일 오전 9시 ~ 오늘 오전 10:15" in page.inner_text("#baseText")
        page.locator("#settings > summary").click()
        page.click("#resetSettings")  # 설정 처음 값으로 → 기본 시각도 오전 11:30
        assert page.input_value("#to") == now.strftime("%Y-%m-%dT11:30")
        page.locator("#settings > summary").click()
        assert len(page.input_value("#cafeList").split("\n")) == 12 and "16624720" in page.input_value("#cafeList")

        # 유튜브 목록: 기본 21개 · 추가 · 삭제 · 기본으로 되돌리기
        assert page.locator("#ytList li").count() == 21
        assert page.locator("#ytList li a").first.inner_text() == "https://www.youtube.com/watch?v=qCzKGyMaDq4"
        page.evaluate("youtube.length = 0; saveYoutube()")
        page.fill("#ytInput", "https://youtu.be/abcdefghijk https://www.youtube.com/watch?v=zzzzzzzzzzz&t=3 엉뚱한주소")
        page.click("#ytAdd")
        assert page.locator("#ytList li").count() == 2 and page.input_value("#ytInput") == "엉뚱한주소"
        page.locator("#ytList li").nth(1).locator("button").click()
        assert page.locator("#ytList li a").all_inner_texts() == ["https://www.youtube.com/watch?v=abcdefghijk"]
        page.reload()  # 저장됨
        assert page.locator("#ytList li a").all_inner_texts() == ["https://www.youtube.com/watch?v=abcdefghijk"]

        # 테스트용 동호회 두 곳, 기간 2026-10-11 12:00 ~ 2026-10-12 12:00
        page.locator("#settings > summary").click()
        page.fill("#cafeList", "https://cafe.naver.com/f-e/cafes/111/menus/0\nhttps://cafe.naver.com/f-e/cafes/222/menus/0")
        page.locator("#cafeList").dispatch_event("change")
        page.fill("#from", "2026-10-11T12:00")
        page.fill("#to", "2026-10-12T12:00")
        # 언론·커뮤니티는 기본으로 켜져 있음 → 이 테스트는 동호회만 (언론·커뮤니티는 test_lx3_news_community)
        assert page.is_checked("#chCafe") and page.is_checked("#chNews") and page.is_checked("#chCommunity")
        page.uncheck("#chNews")
        page.uncheck("#chCommunity")
        page.click("#search")
        page.locator("#summary", has_text="찾은 글").wait_for(timeout=240000)
        summary = page.inner_text("#summary")
        rows = page.locator("#results tbody tr")
        got = [(rows.nth(i).locator("td").nth(1).inner_text(), rows.nth(i).locator("td").nth(2).inner_text(),
                rows.nth(i).locator("td").nth(3).inner_text(), rows.nth(i).locator("td").nth(4).inner_text(),
                rows.nth(i).locator("input").is_checked()) for i in range(rows.count())]
        # 체크 안 된(관련 없는) 글은 날짜만 보여도 열지 않고 '시간 미확인'으로 둠 → 직접 체크하면 그 글만 열어 확인(오전 글이라 뺌)
        assert got[0] == ("2026-10-11", "AA 동호회", "카시트 질문", "https://cafe.naver.com/aacafe/1010", False), got
        assert "체크하면 작성 시간 확인" in rows.nth(0).locator("td").nth(5).inner_text()
        assert not any(r.startswith("/f-e/cafes/111/articles/1010") for r in server.requests)
        rows.nth(0).locator("input").check()
        page.locator("#summary", has_text="기간 밖 글이라 결과 표에서 뺐습니다").wait_for(timeout=60000)
        got = [(rows.nth(i).locator("td").nth(1).inner_text(), rows.nth(i).locator("td").nth(2).inner_text(),
                rows.nth(i).locator("td").nth(3).inner_text(), rows.nth(i).locator("td").nth(4).inner_text(),
                rows.nth(i).locator("input").is_checked()) for i in range(rows.count())]
        assert got == [
            ("2026-10-11 12:30", "AA 동호회", "전동 시트 사망 사고 기사", "https://cafe.naver.com/aacafe/1006", True),
            ("2026-10-11 15:22", "AA 동호회", "2열 시트 폴딩 오류", "https://cafe.naver.com/aacafe/1003", True),
            ("2026-10-11 18:05", "BB 오너스 - 비비", "아이오닉9 전동시트 리콜 공지", "https://cafe.naver.com/bbcafe/20001", True),
            ("2026-10-12 08:00", "AA 동호회", "카시트 추천 부탁드려요", "https://cafe.naver.com/aacafe/1002", False),
            ("2026-10-12 09:30", "AA 동호회", "팰리세이드 전동시트 끼임 사고 무섭네요", "https://cafe.naver.com/aacafe/1001", True),
        ], (got, summary, page.inner_text("#log"))
        assert "찾은 글 6개 (관련 글로 체크 4개)" in summary, summary  # 시간 미확인 1개 포함 (직접 체크 → 기간 밖이라 뺌)
        # 선택 반전: 체크된 글은 해제, 해제된 글은 체크 → 다시 반전하면 원래대로
        checks = lambda: [rows.nth(i).locator("input").is_checked() for i in range(rows.count())]
        before = checks()
        page.click("#selInvert")
        assert checks() == [not c for c in before] and "5개 중 1개 체크" in page.inner_text("#resultCount")
        page.click("#selInvert")
        assert checks() == before
        page.click("#selNone")
        assert checks() == [False] * 5
        page.click("#selInvert")
        assert checks() == [True] * 5
        for i, c in enumerate(before):  # 원래 체크 상태로
            if not c:
                rows.nth(i).locator("input").uncheck()
        assert checks() == before
        # 선택 삭제: 반전으로 관련 없는 글(카시트)만 체크 → 한꺼번에 삭제, 화면을 다시 열어도 그대로
        page.click("#selInvert")
        assert page.inner_text("#selDelete") == "선택 삭제 (1개)"
        page.click("#selDelete")
        assert rows.count() == 4 and "카시트" not in page.inner_text("#results")
        for _ in range(50):  # 지운 결과가 저장될 때까지
            if page.evaluate("chrome.storage.local.get('lx3Last').then((x) => x.lx3Last.items.length)") == 4:
                break
            page.wait_for_timeout(100)
        page.reload()
        rows.nth(3).wait_for()
        assert rows.count() == 4 and checks() == [False] * 4
        # 체크만 바꿔도 바로 저장 → 다시 열어도 그대로
        page.click("#selAll")
        rows.nth(1).locator("input").uncheck()
        for _ in range(50):
            if page.evaluate("chrome.storage.local.get('lx3Last').then((x) => x.lx3Last.items.filter((i) => i.checked).length)") == 3:
                break
            page.wait_for_timeout(100)
        page.reload()
        rows.nth(3).wait_for()
        assert checks() == [True, False, True, True], checks()
        page.click("#selAll")
        # 동호회 이름·영문 주소가 설정 표에 채워진다
        assert page.locator("#cafeInfo tbody tr").nth(1).locator("td").nth(2).text_content() == "BB 오너스 - 비비"
        assert page.locator("#cafeInfo tbody tr").nth(0).locator("input").input_value() == "aacafe"

        # 새 파일로 받기
        page.click("#saveList")
        with page.expect_download() as dl:
            take(page, "#getList")  # 준비되면 반짝이는 받기 버튼을 눌러 받음
        new_file = tmp_path / ("new_" + dl.value.suggested_filename)
        dl.value.save_as(new_file)
        assert dl.value.suggested_filename == f"{seoul_today():%Y%m%d}_팰리세이드 전동시트 관련 채널별 버즈량 현황.xlsx"

        # 기존 파일에 이어 쓰기: 이미 있는 글(aacafe/1001)은 체크가 풀린다
        buzz = tmp_path / "20261011_팰리세이드 북미 사망사고 관련 채널별 버즈량.xlsx"
        make_buzz_file(buzz)
        page.set_input_files("#listFile", str(buzz))
        page.locator("#listFileInfo", has_text="✔").wait_for()
        assert "이미 파일에 있음" in rows.nth(3).inner_text() and not rows.nth(3).locator("input").is_checked()
        rows.nth(0).locator("button.del").click()  # 필요 없는 글 삭제
        page.locator("#settings > summary").click()
        page.fill("#saveFolder", "팰리세이드 모니터링/../일일보고")
        page.locator("#saveFolder").dispatch_event("change")
        assert page.input_value("#saveFolder") == "팰리세이드 모니터링/일일보고"
        # 크롬 다운로드 기능에 넘기는 저장 경로 확인 (Playwright 는 받은 파일 이름을 임의로 바꾸므로)
        page.evaluate("const _dl = chrome.downloads.download.bind(chrome.downloads); chrome.downloads.download = (o) => { window.__dl = o; return _dl(o); }; 0")
        page.click("#saveList")
        with page.expect_download() as dl:
            take(page, "#getList")  # 준비되면 반짝이는 받기 버튼을 눌러 받음
        appended = tmp_path / "appended.xlsx"
        dl.value.save_as(appended)
        assert page.evaluate("window.__dl.url.slice(0, 5)") == "data:"  # blob: 이 아니어야 맥 파일 정보 '출처'가 남지 않음
        assert page.evaluate("window.__dl.filename") == f"팰리세이드 모니터링/일일보고/{seoul_today():%Y%m%d}_팰리세이드 북미 사망사고 관련 채널별 버즈량.xlsx"
        page.locator("#saveInfo", has_text="다운로드 / 팰리세이드 모니터링/일일보고 폴더에").wait_for()

        # 체크한 글 + 유튜브 목록 → 댓글 수집 화면
        page.click("#toComments")
        page.wait_for_url("**/app.html")
        assert "카페 글 2개, 유튜브 영상 1개" in page.inner_text("#handoff")
        assert page.input_value("#urls").split("\n") == [
            "https://cafe.naver.com/aacafe/1003", "https://cafe.naver.com/bbcafe/20001", "https://www.youtube.com/watch?v=abcdefghijk"]

        # naver.me 짧은 주소도 엑셀에는 https://cafe.naver.com/카페주소/글번호 로
        page.fill("#urls", "https://naver.me/xSBkYEbW")
        page.click("#start")
        with page.expect_download(timeout=120000) as dl:
            take(page, "#download")  # 준비되면 반짝이는 받기 버튼을 눌러 받음
        raw = tmp_path / dl.value.suggested_filename
        dl.value.save_as(raw)
        assert "댓글 수집" in page.locator("nav.menu a.on").inner_text()
        ctx.close()
    server.shutdown()
    assert naver_api == []
    assert any("/cafes/111/" in r and "page=5" in r for r in server.requests), server.requests  # 기간 전 글뿐인 쪽이 한 번 나와도 계속
    assert not any("/cafes/111/" in r and "page=6" in r for r in server.requests), server.requests  # 3·4·5쪽 연달아 기간 전 → 멈춤
    assert any(r.startswith("/f-e/cafes/111/articles/1010") for r in server.requests)  # 직접 체크한 뒤에 시간 확인

    # 엑셀 '복구' 경고가 나지 않게: 틀 고정(3행) 아래에서 화면이 시작해야 한다
    import re
    import zipfile
    for f in (new_file, appended):
        view = re.search(r"<sheetView\b.*?</sheetView>", zipfile.ZipFile(f).read("xl/worksheets/sheet1.xml").decode()).group(0)
        split = int(float(re.search(r'ySplit="([\d.]+)"', view).group(1)))
        assert int(re.search(r'topLeftCell="[A-Z]+(\d+)"', view).group(1)) > split, view
        assert int(re.search(r'activeCell="[A-Z]+(\d+)"', view).group(1)) > split, view

    ws = load_workbook(new_file)["채널별 버즈량 현황"]
    data = [[c.value for c in r[1:7]] for r in ws.iter_rows(min_row=4)]
    assert [d[0] for d in data] == [1, 2, 3, 4]
    assert [d[1] for d in data] == ["동호회"] * 4
    assert [d[2] for d in data] == ["AA 동호회", "AA 동호회", "BB 오너스 - 비비", "AA 동호회"]
    assert data[1][3] == datetime(2026, 10, 11)  # 엑셀 게시일은 날짜만 (작성 시간은 결과 표에)
    assert [d[5] for d in data] == ["https://cafe.naver.com/aacafe/1006", "https://cafe.naver.com/aacafe/1003",
                                     "https://cafe.naver.com/bbcafe/20001", "https://cafe.naver.com/aacafe/1001"]
    assert ws["G5"].hyperlink.target == "https://cafe.naver.com/aacafe/1003"
    assert ws["B3"].value == "순번" and ws["B4"].border.left.style == "thin" and ws["E4"].number_format == "mm-dd-yy"

    ws = load_workbook(appended)["채널별 버즈량 현황"]
    data = [[c.value for c in r[1:7]] for r in ws.iter_rows(min_row=4)]
    assert [d[0] for d in data] == [1, 2, 3, 4]
    assert [d[5] for d in data[2:]] == ["https://cafe.naver.com/aacafe/1003", "https://cafe.naver.com/bbcafe/20001"]
    assert ws["G5"].hyperlink.target == "https://cafe.naver.com/f-e/cafes/111/articles/1001"  # 기존 링크 유지
    assert ws["G7"].hyperlink.target == "https://cafe.naver.com/bbcafe/20001"
    assert ws["B7"].border.left.style == "thin" and ws["E7"].number_format == "yyyy-mm-dd"  # 마지막 동호회 행 서식

    cafe = list(load_workbook(raw)["동호회"].values)
    assert cafe[1][4] == "https://cafe.naver.com/aacafe/1001", cafe[1]


def sheet_view(path, sheet_xml="xl/worksheets/sheet1.xml"):
    import re
    import zipfile
    xml = zipfile.ZipFile(path).read(sheet_xml).decode()
    view = (re.search(r"<sheetView\b[^>]*[^/]>.*?</sheetView>", xml, re.S) or re.search(r"<sheetView\b[^>]*/>", xml)).group(0)
    top = re.search(r'topLeftCell="([A-Z]+\d+)"', view)
    act = re.search(r'activeCell="([A-Z]+\d+)"', view)
    return (top.group(1) if top else None), (act.group(1) if act else None)


def test_final_db(tmp_path: Path):
    """최종 DB: 등록한 최종 파일에 파일 선택 없이 이어 쓰고(결과는 오늘 파일로 DB 저장), 같은 날 다시 받으면 오늘 파일에 이어 씀.
    '별도 파일로 작성'은 새 파일·DB 저장 안 함. 수정본을 올리면 그 파일에 이어 씀. 댓글 수집도 같은 방식.
    받은 엑셀은 커서가 마지막 행 바로 아래에 있다."""
    buzz = tmp_path / "20261011_버즈량.xlsx"
    make_buzz_file(buzz)
    raw = tmp_path / "20261008_raw_data.xlsx"
    make_template(raw)
    today = f"{seoul_today():%Y%m%d}"
    with sync_playwright() as p:
        ctx = p.chromium.launch_persistent_context(
            str(tmp_path / "profile"), executable_path=CHROMIUM, headless=True, timezone_id="Asia/Seoul",
            args=[f"--disable-extensions-except={EXT_DIR}", f"--load-extension={EXT_DIR}", "--no-proxy-server"],
            accept_downloads=True)
        ctx.route("https://www.youtube.com/**", lambda route: route.fulfill(
            status=200, content_type="application/json" if "/youtubei/" in route.request.url else "text/html",
            body=json.dumps(YT_PAGES.get(json.loads(route.request.post_data or "{}").get("continuation"), {}))
            if "/youtubei/" in route.request.url else YT_HTML))
        ctx.add_cookies(NAVER_LOGIN)  # 네이버 로그인된 상태 (로그인이 풀려 있으면 수집을 시작하지 않음)
        sw = ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event("serviceworker")
        ext = f"chrome-extension://{sw.url.split('/')[2]}"
        page = ctx.new_page()
        dialogs = []
        page.on("dialog", lambda d: (dialogs.append(d.message), d.accept()))

        def db_upload(kind, button_index, path):
            with page.expect_file_chooser() as fc:
                page.locator(f"section[data-kind={kind}] button", has_text=button_index).first.click() if isinstance(button_index, str) \
                    else page.locator(f"section[data-kind={kind}] tbody tr").nth(button_index).locator("button.up").click()
            fc.value.set_files(str(path))
            page.locator("#dbInfo", has_text="✔").wait_for()

        def db_rows(kind):
            # 화면이 표를 채우기 전에 읽지 않도록 줄이 나타날 때까지 잠깐 기다림 (없으면 빈 목록)
            try:
                page.locator(f"section[data-kind={kind}] tbody tr").first.wait_for(timeout=3000)
            except Exception:
                pass
            return page.locator(f"section[data-kind={kind}] tbody tr").all_inner_texts()

        # 1) 최종 DB 에 지금까지의 최종 파일 등록 (파일명 앞 날짜로)
        page.goto(f"{ext}/db.html")
        db_upload("buzz", "파일 등록", buzz)
        assert "2026-10-11" in db_rows("buzz")[0] and "최종" in db_rows("buzz")[0] and "마지막 순번 2" in db_rows("buzz")[0]

        def lx3_save(aids):
            page.goto(f"{ext}/lx3.html")
            page.evaluate("lx3Init")  # 화면 준비(지난 결과 불러오기)가 끝난 뒤에 글을 넣음
            page.locator("#listFileInfo", has_text="✔").wait_for(state="attached")
            page.evaluate("""(aids) => {
              cafeNames['111'] = 'AA 동호회'; cafeSlugs['111'] = 'aacafe';
              items = aids.map((a, i) => ({ key: '111/' + a, cafeId: '111', cafeIndex: 0, articleId: a, slug: '', title: '시트 리콜 ' + a,
                text: '', date: new Date(2026, 9, 12, 9, i), hasTime: true, ambiguous: false, checked: true, related: true, note: '', dup: false }));
              markDuplicates(); renderResults(); }""", aids)
            page.click("#saveList")
            with page.expect_download() as dl:
                take(page, "#getList")  # 준비되면 반짝이는 받기 버튼을 눌러 받음
            out = tmp_path / f"buzz_{len(list(tmp_path.glob('buzz_*')))}.xlsx"
            dl.value.save_as(out)
            page.locator("#saveInfo", has_text="✔").wait_for()
            return out, dl.value.suggested_filename

        def serials(path):
            ws = load_workbook(path)["채널별 버즈량 현황"]
            return [(r[1].value, r[6].value) for r in ws.iter_rows(min_row=4)]

        # 2) 파일을 고르지 않아도 최종 DB 파일에 이어 씀. 이미 있는 글(1001)은 빠짐
        page.goto(f"{ext}/lx3.html")
        page.locator("#listFileInfo", has_text="최종 DB 파일(2026-10-11").wait_for(state="attached")
        out1, name1 = lx3_save(["1001", "1002"])
        assert name1 == f"{today}_버즈량.xlsx"
        assert serials(out1)[-1] == (3, "https://cafe.naver.com/aacafe/1002") and len(serials(out1)) == 3
        assert sheet_view(out1) == ("A4", "A7")  # 커서: 마지막 행(6) 바로 아래, 화면은 위 행들이 보이게
        assert not any("첨부하지 않았고" in m for m in dialogs)
        # 3) 같은 날 다시 받으면 방금 저장한 오늘 파일에 이어 씀
        out2, _ = lx3_save(["1003"])
        assert serials(out2)[-1] == (4, "https://cafe.naver.com/aacafe/1003")
        d = page.inner_text("#diffs")
        assert d.startswith("오늘 게시물 2건 (전일 대비 전일 기록 없음)") and "동호회 2건" in d, d  # 같은 날 1건 + 1건 · 채널별 줄도
        page.goto(f"{ext}/db.html")
        rows = db_rows("buzz")
        assert len(rows) == 2 and f"{today[:4]}-{today[4:6]}-{today[6:]}" in rows[0] and "마지막 순번 4" in rows[0], rows
        # 전일(직전 기록일) 5건이었다면 오늘 3건째 저장 후 ▼ 2 건(파란색)
        page.goto(f"{ext}/db.html")
        page.evaluate("""async () => { const r = (await dbList('buzz')).find((x) => x.date === '20261011');
          r.stats = { posts: 5 }; await dbTx('readwrite', (s) => s.put(r)); }""")
        lx3_save(["1005"])
        d = page.inner_text("#diffs")
        assert d.startswith("오늘 게시물 3건 (10-11 (일) 대비 ▼ 2 건)") and "동호회 3건" in d, d
        assert page.locator("#diffs .diff").first.get_attribute("class") == "diff down"
        page.goto(f"{ext}/db.html")
        assert "게시물 3건 ▼ 2 건" in db_rows("buzz")[0] and "게시물 5건 전일 기록 없음" in db_rows("buzz")[1], db_rows("buzz")
        # 4) 별도 파일로 작성: 새 파일(순번 1부터), 최종 DB 는 그대로
        page.goto(f"{ext}/lx3.html")
        page.evaluate("lx3Init")
        page.evaluate("""() => { cafeNames['111'] = 'AA 동호회'; cafeSlugs['111'] = 'aacafe';
          items = [{ key: '111/1009', cafeId: '111', cafeIndex: 0, articleId: '1009', slug: '', title: '따로', text: '',
            date: new Date(2026, 9, 12, 9, 0), hasTime: true, ambiguous: false, checked: true, related: true, note: '', dup: false }];
          renderResults(); }""")
        page.check("#separate")
        assert "별도 파일로 작성" in page.locator("#listFileInfo").text_content()
        page.click("#saveList")
        with page.expect_download() as dl:
            take(page, "#getList")  # 준비되면 반짝이는 받기 버튼을 눌러 받음
        sep = tmp_path / "separate.xlsx"
        dl.value.save_as(sep)
        assert serials(sep) == [(1, "https://cafe.naver.com/aacafe/1009")]
        page.goto(f"{ext}/db.html")
        assert "마지막 순번 5" in db_rows("buzz")[0]
        # 5) 엑셀에서 고친 수정본을 오늘 날짜에 올리면 그 파일에 이어 씀
        fixed = tmp_path / f"{today}_버즈량_수정.xlsx"
        from openpyxl import load_workbook as _lw
        wb = _lw(out2)
        ws = wb["채널별 버즈량 현황"]
        ws.append([None, 10, "언론", "연합뉴스", None, "직접 넣은 기사", "https://n.news.naver.com/y"])
        wb.save(fixed)
        db_upload("buzz", 0, fixed)
        assert "직접 올림" in db_rows("buzz")[0] and "마지막 순번 10" in db_rows("buzz")[0]
        # 수정본을 올리면 그날 건수를 파일에서 다시 셈 (전날 파일 마지막 순번 2 뒤의 행: 3·4·10 → 3건)
        assert "게시물 3건" in db_rows("buzz")[0] and "언론 1건" in db_rows("buzz")[0], db_rows("buzz")
        out3, _ = lx3_save(["1004"])
        assert serials(out3)[-2:] == [(10, "https://n.news.naver.com/y"), (11, "https://cafe.naver.com/aacafe/1004")]

        # 5-2) '이어서 작성'에서 예전 날짜(10-11) 파일을 고르면 그 파일 뒤에 이어 쓰고, 찾기 시작을 그 파일의 수집 끝으로
        page.goto(f"{ext}/lx3.html")
        page.evaluate("""async () => { const r = (await dbList('buzz')).find((x) => x.date === '20261011');
          r.rangeEnd = new Date(2026, 9, 11, 11, 30).getTime(); await dbTx('readwrite', (s) => s.put(r)); }""")
        page.reload()
        page.evaluate("lx3Init")
        page.locator("#listFileInfo", has_text="✔").wait_for(state="attached")
        opts = page.locator("#baseSelect option").all_inner_texts()
        assert "· 최종" in opts[0] and today[:4] in opts[0] and any("2026-10-11" in o for o in opts), opts
        old_opt = [o for o in page.locator("#baseSelect option").all() if "2026-10-11" in o.inner_text()][0].get_attribute("value")
        page.select_option("#baseSelect", old_opt)
        page.locator("#listFileInfo", has_text="최종 DB 파일(2026-10-11").wait_for(state="attached")
        assert page.input_value("#from") == "2026-10-11T11:30" and "그 파일의 수집 끝" in page.inner_text("#rangeInfo")
        page.evaluate("""() => { cafeNames['111'] = 'AA 동호회'; cafeSlugs['111'] = 'aacafe';
          items = [{ key: '111/1005', cafeId: '111', cafeIndex: 0, articleId: '1005', slug: '', title: '예전 파일에 이어', text: '',
            date: new Date(2026, 9, 12, 9, 0), hasTime: true, ambiguous: false, checked: true, related: true, note: '', dup: false }];
          markDuplicates(); renderResults(); }""")
        page.click("#saveList")
        with page.expect_download() as dl:
            take(page, "#getList")  # 준비되면 반짝이는 받기 버튼을 눌러 받음
        out4 = tmp_path / "buzz_from_old.xlsx"
        dl.value.save_as(out4)
        assert serials(out4)[-1] == (3, "https://cafe.naver.com/aacafe/1005"), serials(out4)  # 10-11 파일(순번 2까지) 뒤에
        # 저장하면 다시 '최종 DB 가장 최근'(오늘 파일)으로
        page.locator("#saveInfo", has_text="✔").wait_for()
        assert "· 최종" in page.locator("#baseSelect option:checked").inner_text()

        # 6) 댓글 수집도 최종 DB 의 raw data 에 이어 씀
        page.goto(f"{ext}/db.html")
        db_upload("raw", "파일 등록", raw)
        # '내용' 칸: 시트별 마지막 연번 (언론 → 유튜브 → 동호회 → 자동차 커뮤니티, 한 줄에 하나)
        assert "마지막 연번\n언론 1\n유튜브 3\n동호회 2\n자동차 커뮤니티 1" in db_rows("raw")[0], db_rows("raw")
        # 예전 버전이 저장한 모양('동호회 마지막 연번 …')은 화면을 열 때 채널별로 바뀐다
        page.evaluate("""async () => { const r = (await dbList('raw')).find((x) => x.date === '20261008');
          r.stats = { comments: 10, youtube: 2 }; r.summary = '동호회 마지막 연번 2'; await dbTx('readwrite', (s) => s.put(r)); }""")
        page.reload()
        page.locator("section[data-kind=raw] tbody tr", has_text="자동차 커뮤니티 1").wait_for(timeout=10000)
        assert "동호회 마지막 연번" not in db_rows("raw")[0]
        page.goto(f"{ext}/app.html")
        page.locator("#templateInfo", has_text="최종 DB 파일(2026-10-08").wait_for()
        page.fill("#urls", "https://youtu.be/abcdefghijk")
        page.click("#start")
        with page.expect_download(timeout=60000) as dl:
            take(page, "#download")  # 준비되면 반짝이는 받기 버튼을 눌러 받음
        rawout = tmp_path / "rawout.xlsx"
        dl.value.save_as(rawout)
        assert dl.value.suggested_filename == f"{today}_raw_data.xlsx"
        page.locator("#summary", has_text="최종 DB에 오늘 파일로 저장").wait_for()
        # 엑셀 순서(언론 → 유튜브 → 동호회 → 자동차 커뮤니티)
        # 네 채널을 늘 (글이 없으면 0건)
        want = ["오늘 언론 댓글 0건 (10-08 (목) 대비 변동 없음)", "유튜브 댓글 4건 (10-08 (목) 대비 ▲ 2 건)",
                "오늘 카페 댓글 0건 (10-08 (목) 대비 ▼ 10 건)", "오늘 커뮤니티 댓글 0건 (10-08 (목) 대비 변동 없음)"]
        assert page.inner_text("#diffs").replace("\n", "") == "".join(want), page.inner_text("#diffs")
        assert page.locator("#diffs .diff.up").inner_text() == "▲ 2 건"
        wb = load_workbook(rawout)
        assert list(wb["언론"].values)[1][3] == "언론 댓글"  # 기존 파일에 이어 쓴 것
        assert [r[3] for r in list(wb["유튜브"].values)[1:]] == ["좋아요", "답글이에요", "멋져요", "마지막"]
        page.goto(f"{ext}/db.html")
        page.locator("section[data-kind=raw] tbody tr").nth(1).wait_for()  # 표가 채워질 때까지
        assert len(db_rows("raw")) == 2 and "최종" in db_rows("raw")[0]
        assert "마지막 연번\n언론 1\n유튜브 4\n동호회 2\n자동차 커뮤니티 1" in db_rows("raw")[0], db_rows("raw")  # 유튜브는 오늘 수집으로 교체
        # ▲ 표시(전일 대비 증가)가 있는 줄에서도 '수정본 올리기'가 눌림 (▲ 표시도 'up' 이름이라 버튼 대신 거기에 붙던 문제)
        assert page.locator("section[data-kind=raw] tbody tr").nth(0).locator(".diff.up").count() >= 1
        db_upload("raw", 0, rawout)
        assert "직접 올림" in db_rows("raw")[0] and "수정본" not in db_rows("raw")[0].split("\n")[0]
        assert "바꿨습니다" in page.locator("section[data-kind=raw] tbody tr").nth(0).inner_text()  # 그 줄에 안내
        assert "유튜브 4건" in db_rows("raw")[0]  # 유튜브 건수는 올린 파일에서 다시 셈
        # 맨 위 '오늘의 대시보드': 네 채널 타일(게시물·댓글)과 메일 복사 버튼
        page.wait_for_function("document.querySelector('#dashBody').innerText.includes('DASHBOARD')")
        dash = page.inner_text("#dashBody")
        for ch in ("언론", "유튜브", "동호회", "자동차 커뮤니티"):
            assert ch in dash, dash
        assert "게시물 수" in dash and "댓글 수" in dash and "오늘의 신규" in dash, dash
        assert page.locator("#dashBody img").count() == 1
        assert page.is_enabled("#dashCopy")
        # 이름을 누르면 그 곳의 게시물(영상) 주소와 게시물별 댓글 수 · 짧은 이름 정하기 버튼
        names = page.locator("#dashBody a[data-alias]")
        assert names.count() >= 1
        names.first.click()
        page.locator("#dashLinks").wait_for()
        pop = page.inner_text("#dashLinks")
        assert "댓글" in pop and "http" in pop and "짧은 이름 정하기" in pop, pop
        assert page.locator("#dashLinks td a").count() >= 1
        page.click("#dashLinks .dl-close")
        page.locator("#dashLinks").wait_for(state="detached")
        ctx.close()
    assert not any("첨부하지 않았고" in m or "고르지 않았고" in m for m in dialogs), dialogs


def test_resume(tmp_path: Path):
    """중단 후 이어하기: 수집·찾기 중 진행 상황이 저장돼 있으면, 화면을 다시 열 때 이어서 할지 묻고
    남은 것부터 계속한다(이미 한 것은 다시 하지 않음)."""
    server = start_fake_cafe(tmp_path)
    port = server.server_address[1]
    with sync_playwright() as p:
        ctx = p.chromium.launch_persistent_context(
            str(tmp_path / "profile"), executable_path=CHROMIUM, headless=True, timezone_id="Asia/Seoul",
            args=[f"--disable-extensions-except={EXT_DIR}", f"--load-extension={EXT_DIR}",
                  f"--host-resolver-rules=MAP cafe.naver.com 127.0.0.1:{port}", "--no-proxy-server", "--ignore-certificate-errors"],
            accept_downloads=True)
        yt_down = {"on": False}  # True 면 유튜브 접속 실패 (다시 수집 확인용)
        ctx.route("https://www.youtube.com/**", lambda route: route.fulfill(status=503, body="") if yt_down["on"] else route.fulfill(
            status=200, content_type="application/json" if "/youtubei/" in route.request.url else "text/html",
            body=json.dumps(YT_PAGES.get(json.loads(route.request.post_data or "{}").get("continuation"), {}))
            if "/youtubei/" in route.request.url else YT_HTML))
        ctx.add_cookies(NAVER_LOGIN)  # 네이버 로그인된 상태 (로그인이 풀려 있으면 수집을 시작하지 않음)
        sw = ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event("serviceworker")
        ext = f"chrome-extension://{sw.url.split('/')[2]}"
        page = ctx.new_page()
        dialogs = []
        page.on("dialog", lambda d: (dialogs.append(d.message), d.accept()))

        # 0) 실패한 항목 다시 수집: 실패하면 버튼이 생기고, 누르면 실패한 것만 다시 수집
        page.goto(f"{ext}/app.html")
        page.wait_for_timeout(1000)
        page.check("#separate")
        page.fill("#urls", "https://youtu.be/abcdefghijk")
        yt_down["on"] = True
        page.click("#start")
        with page.expect_download(timeout=60000):
            take(page, "#download")  # 준비되면 반짝이는 받기 버튼을 눌러 받음
        page.locator("#retryFailed", has_text="실패한 1개 다시 수집").wait_for(timeout=10000)
        assert page.locator("#progress tbody tr").nth(0).locator("button", has_text="다시 수집").count() == 1  # 실패한 줄마다
        assert "댓글 수집 실패 1개" in page.inner_text("#failBox") and "youtu.be/abcdefghijk" in page.inner_text("#failList")
        # 화면을 다시 열어도 실패 목록·다시 수집 버튼이 남아 있음
        page.reload()
        page.locator("#retryFailed", has_text="실패한 1개 다시 수집").wait_for(timeout=10000)
        page.check("#separate")
        yt_down["on"] = False
        page.click("#retryFailed")
        with page.expect_download(timeout=60000) as dl:
            take(page, "#download")  # 준비되면 반짝이는 받기 버튼을 눌러 받음
        retried = tmp_path / "retried.xlsx"
        dl.value.save_as(retried)
        assert [r[3] for r in list(load_workbook(retried)["유튜브"].values)[1:]] == ["좋아요", "답글이에요", "멋져요", "마지막"]
        assert page.is_hidden("#retryFailed")

        # 1) 댓글 수집: 2개 중 1개(카페 글) 끝난 상태로 중단됨 → 다시 열면 이어서 2번째(유튜브)만 수집
        page.goto(f"{ext}/app.html")
        page.wait_for_timeout(1500)  # 화면이 다 열린 뒤(이어하기 확인이 끝난 뒤)에 저장
        page.evaluate("""() => saveResume('comments', {
          urls: ['https://cafe.naver.com/mycafe/789', 'https://youtu.be/abcdefghijk'], done: 1, separate: true, attached: false,
          results: [{ platform: 'cafe', url: 'https://cafe.naver.com/mycafe/789', sheetUrl: 'https://cafe.naver.com/mycafe/789', cafeId: '', cafeUrl: 'mycafe',
            articleId: '789', title: '', author: '', method: '화면', error: '',
            comments: [{ commentId: 'x', isReply: false, parentId: '', nickname: 'a', content: '중단 전 댓글', writtenAt: '2026.10.19. 10:00', isDeleted: false }] }] })""")
        before = len(server.requests)
        page.reload()
        with page.expect_download(timeout=60000) as dl:
            take(page, "#download")  # 준비되면 반짝이는 받기 버튼을 눌러 받음
        out = tmp_path / "resumed.xlsx"
        dl.value.save_as(out)
        assert any("중단된 댓글 수집이 있습니다 (2개 중 1개 완료" in m for m in dialogs), dialogs
        assert len(server.requests) == before  # 끝난 카페 글은 다시 열지 않음
        wb = load_workbook(out)
        assert [r[3] for r in list(wb["동호회"].values)[1:]] == ["중단 전 댓글"]
        assert [r[3] for r in list(wb["유튜브"].values)[1:]] == ["좋아요", "답글이에요", "멋져요", "마지막"], page.inner_text("#progress") + page.inner_text("#summary")
        assert page.evaluate("loadResume('comments')") is None  # 끝나면 지움

        # 2) 게시물 찾기: 동호회 2곳 중 1곳 끝난 상태로 중단됨 → 이어서 2번째 동호회만 찾음
        page.goto(f"{ext}/lx3.html")
        page.wait_for_timeout(1500)
        page.evaluate("""() => saveResume('lx3', { from: '2026-10-11T12:00', to: '2026-10-12T12:00', q: '시트', ids: ['111', '222'], nextCafe: 1,
          items: [{ key: '111/1001', cafeId: '111', cafeIndex: 0, articleId: '1001', slug: 'aacafe', title: '중단 전에 찾은 글', text: '',
            date: new Date(2026, 9, 12, 9, 30).getTime(), hasTime: true, ambiguous: false, checked: true, related: true, note: '', dup: false }] })""")
        before = len(server.requests)
        page.reload()
        page.locator("#summary", has_text="찾은 글").wait_for(timeout=120000)
        assert any("중단된 게시물 찾기가 있습니다 (동호회 2곳 중 1곳 완료, 찾은 글 1개" in m for m in dialogs), dialogs
        new = server.requests[before:]
        assert not any("/cafes/111/menus" in r for r in new) and any("/cafes/222/menus" in r for r in new), new
        titles = page.locator("#results tbody tr td:nth-child(4)").all_inner_texts()
        assert titles == ["아이오닉9 전동시트 리콜 공지", "중단 전에 찾은 글"], titles
        assert page.evaluate("loadResume('lx3')") is None
        ctx.close()
    server.shutdown()


# ---------------------------------------------------------------------------
# 언론(네이버 뉴스 검색·댓글 상자) · 자동차 커뮤니티(보배드림·클리앙·뽐뿌) 흉내
# ---------------------------------------------------------------------------

def news_item(press, press_home, date_text, title, ext_url, naver_url=None):
    naver = f'<a class="info" href="{naver_url}">네이버뉴스</a>' if naver_url else ""
    return (
        '<li class="bx"><div class="news_wrap"><div class="news_info"><div class="info_group">'
        f'<a class="info press" href="{press_home}">{press}</a><span class="info">{date_text}</span>{naver}</div></div>'
        f'<a class="news_tit" href="{ext_url}" title="{title}">{title}</a>'
        f'<div class="news_dsc"><a class="api_txt_lines dsc_txt_wrap" href="{ext_url}">{title} 관련 요약문입니다. 자세한 내용은 기사에서 확인하세요.</a></div>'
        "</div></li>"
    )


NEWS_SEARCH = (
    '<html><body><ul class="list_news">'
    + news_item("연합뉴스", "https://www.yna.co.kr/", "2026.10.21.", "팰리세이드 전동시트 끼임 사고 리콜",
                "https://www.yna.co.kr/view/AKR001", "https://n.news.naver.com/mnews/article/001/0000000001?sid=103")
    + news_item("컨슈머치", "https://www.consumuch.com/", "2026.10.22.", "팰리세이드 2열 전동시트 결함 논란",
                "https://www.consumuch.com/news/articleView.html?idxno=79352&iqfrm=naver")
    + news_item("한국일보", "https://www.hankookilbo.com/", "2026.10.20.", "팰리세이드 전동시트 지난 기사",
                "https://www.hankookilbo.com/News/Read/A1", "https://n.news.naver.com/mnews/article/469/0000000003?sid=101")
    + "</ul></body></html>"
)

NEWS_ARTICLE = (
    '<html><head><meta property="og:title" content="팰리세이드 전동시트 끼임 사고 리콜"></head><body>'
    '<div class="media_end_head_top_logo"><img title="연합뉴스"></div>'
    '<h2 id="title_area">팰리세이드 전동시트 끼임 사고 리콜</h2>'
    '<span class="media_end_head_info_datestamp_time _ARTICLE_DATE_TIME" data-date-time="2026-10-21 15:00:00">2026.10.21. 오후 3:00</span>'
    "</body></html>"
)


def news_cbox(url):
    from urllib.parse import parse_qs, urlparse
    q = parse_qs(urlparse(url).query)
    if q.get("parentCommentNo"):
        lst = [{"commentNo": 1, "contents": "부모 댓글", "regTime": "2026-10-21T16:00:00+0900"},
               {"commentNo": 11, "contents": "답글도 모아요", "regTime": "2026-10-21T16:05:00+0900"}]
    else:
        lst = [{"commentNo": 1, "contents": "리콜 빨리 해라", "regTime": "2026-10-21T16:00:00+0900", "replyCount": 1},
               {"commentNo": 2, "contents": "", "regTime": "2026-10-21T16:10:00+0900", "deleted": True},
               {"commentNo": 3, "contents": "아이 키우는 집은 무섭겠다", "regTime": "2026-10-21T17:30:00+0900", "replyCount": 0}]
    data = {"success": True, "result": {"objectTitle": "팰리세이드 전동시트 끼임 사고 리콜", "count": {"comment": 3},
                                        "pageModel": {"totalPages": 1}, "commentList": lst}}
    return "cb(" + json.dumps(data, ensure_ascii=False) + ");"


BOBAE_LIST = (
    "<html><body><table>"
    '<tr class="list"><td class="pl14"><a class="bsubject" href="/view?code=national&No=2398545&bm=1">싼타페 시트 결함 문의드립니다</a></td>'
    '<td class="date">2026.10.21 16:20</td></tr>'
    '<tr class="list"><td class="pl14"><a class="bsubject" href="/view?code=national&No=2398500&bm=1">팰리세이드 시트 지난 글</a></td>'
    '<td class="date">2026.10.18 10:00</td></tr>'
    "</table></body></html>"
)
BOBAE_VIEW = (
    '<html><body><div class="writerProfile"><span class="countGroup">2026.10.21 16:20</span></div>'
    '<div class="commentlistbox"><ul class="basiclist">'
    '<li><dl><dt><span class="date">2026.10.21 17:00</span></dt><dd id="small_cmt_1">서비스센터 가 보세요</dd></dl></li>'
    '<li><dl><dt><span class="date">2026.10.21 17:10</span></dt><dd id="small_cmt_2">저도 같은 증상이에요</dd></dl></li>'
    "</ul></div></body></html>"
)
CLIEN_LIST = (
    "<html><body>"
    '<div class="list_item"><a class="list_subject" href="/service/board/cm_car/111?od=T31">팰리세이드 전동시트 또 고장났네요</a>'
    '<span class="timestamp">2026-10-21 18:00:00</span></div>'
    '<div class="list_item"><a class="list_subject" href="/service/board/cm_car/112?od=T31">타이어 교체 후기</a>'
    '<span class="timestamp">2026-10-21 17:00:00</span></div>'
    '<div class="list_item"><a class="list_subject" href="/service/board/cm_car/100?od=T31">팰리세이드 시트 옛날 글</a>'
    '<span class="timestamp">2026-10-19 06:00:00</span></div>'
    "</body></html>"
)
CLIEN_NEWS_LIST = (
    '<html><body><div class="list_item"><a href="/service/board/news/500">오늘의 경제 소식</a>'
    '<span class="timestamp">2026-10-21 13:00:00</span></div></body></html>'
)
CLIEN_VIEW = (
    '<html><body><div class="post_author"><span class="view_count date">2026-10-21 18:00:00</span></div>'
    '<div class="comment_row"><div class="comment_view">센터 예약하세요</div><span class="timestamp">2026-10-21 18:30:00</span></div>'
    '<div class="comment_row"><div class="comment_view">리콜 대상인지 확인해 보세요</div><span class="timestamp">2026-10-21 19:00:00</span></div>'
    "</body></html>"
)
PPOM_HEAD = '<html><head><meta charset="euc-kr"></head><body><div class="board-contents">본문입니다</div>'


def ppom_comment(i, text, when):
    return (f'<div class="comment_wrapper"><div id="commentContent_{i}" class="mid-text-area">{text}</div>'
            f'<span class="eng-day">{when}</span></div>')


# 제목엔 메인+서브 조합이 없고 본문에만 있는 글(사용자 제보 2026-10-28) / 제목에 '팰리세이드'만 있고 본문은 무관 / 제목에 단서 없음
PPOM_BODY = {
    "980170": ("2026-10-22 06:00", "1. 원터치 폴딩 삭제 유지 = 차주 겁나 불편하다고 합니다. 팰리세이드는 3열 쓰면 운전자가 내려서 "
                                   "문열어주고 시트 당겨주고 시트 버튼을 10초이상 누르고 있어야 됩니다"),
    "980171": ("2026-10-22 05:00", "출고 받았습니다. 디자인이 정말 멋지네요"),
    "980172": ("2026-10-22 04:00", "팰리세이드 시트 이야기지만 제목엔 단서가 없음"),
}


def ppom_view(no, c_page):
    if no in PPOM_BODY:
        when, body = PPOM_BODY[no]
        return ('<html><head><meta charset="euc-kr"></head><body>'
                f'<div class="sub-top-text-box">등록일: {when}</div><div class="board-contents">{body}</div>'
                "<span>댓글 [0]</span></body></html>")
    if no == "980149":  # 댓글 5개(삭제 1개 포함)가 두 쪽에 나뉘어 있음
        if c_page == "2":
            body = ppom_comment(4, "둘째 쪽 댓글 하나", "2026-10-22 10:10") + ppom_comment(5, "둘째 쪽 댓글 둘", "2026-10-22 10:20")
        else:
            body = (ppom_comment(1, "리콜 소식 반갑네요", "2026-10-22 09:01") + ppom_comment(2, "삭제된 댓글입니다.", "2026-10-22 09:02")
                    + ppom_comment(3, "끼임 사고 무섭다", "2026-10-22 09:05"))
        return (PPOM_HEAD + '<span>댓글 [5]</span><div id="quote">' + body + "</div>"
                '<div class="comment_page"><a href="view.php?id=car&amp;no=980149&amp;c_page=1">1</a> '
                '<a href="view.php?id=car&amp;no=980149&amp;c_page=2">2</a></div></body></html>')
    # 980150: 화면이 열린 뒤에 댓글을 불러옴 (받아 온 화면엔 없음)
    return PPOM_HEAD + (
        '<span>댓글 [3]</span><div id="cbox"></div><script>setTimeout(function(){var h="";'
        '["늦게 뜨는 댓글 하나","늦게 뜨는 댓글 둘","늦게 뜨는 댓글 셋"].forEach(function(t,i){'
        'h+=\'<div class="comment_wrapper"><div id="commentContent_\'+i+\'" class="mid-text-area">\'+t+\'</div><span class="eng-day">2026-10-22 11:0\'+i+\'</span></div>\';});'
        'document.getElementById("cbox").innerHTML=h;},400);</script></body></html>'
    )


PPOM_LIST = (
    '<html><head><meta charset="euc-kr"></head><body><table>'
    '<tr class="baseList"><td><a href="view.php?id=car&amp;no=980149"><span class="baseList-title">[펠리세이드] 2열 시트 끼임 리콜 소식</span></a>'
    '<span class="list_comment2"><span>5</span></span></td><td><time class="baseList-time">2026-10-22 08:00:00</time></td></tr>'
    '<tr class="baseList"><td><a href="view.php?id=car&amp;no=980150"><span class="baseList-title">팰리세이드 전동시트 리콜 후기</span></a>'
    '<span class="list_comment2"><span>3</span></span></td><td><time class="baseList-time">2026-10-22 07:00:00</time></td></tr>'
    '<tr class="baseList"><td><a href="view.php?id=car&amp;page=1&amp;divpage=184&amp;no=980170"><span class="baseList-title">원터치 폴딩 삭제 유지 후기</span></a></td>'
    '<td><time class="baseList-time">2026-10-22 06:00:00</time></td></tr>'
    '<tr class="baseList"><td><a href="view.php?id=car&amp;no=980171"><span class="baseList-title">팰리세이드 출고 후기</span></a></td>'
    '<td><time class="baseList-time">2026-10-22 05:00:00</time></td></tr>'
    '<tr class="baseList"><td><a href="view.php?id=car&amp;no=980172"><span class="baseList-title">점심 메뉴 추천</span></a></td>'
    '<td><time class="baseList-time">2026-10-22 04:00:00</time></td></tr>'
    '<tr class="baseList"><td><a href="view.php?id=car&amp;no=980100"><span class="baseList-title">팰리세이드 시트 옛날 글</span></a></td>'
    "<td>2026-10-01 08:00:00</td></tr>"
    "</table></body></html>"
)


# 유튜브 영상 화면 (제목·채널·게시일 + 댓글 첫 토큰)
YT_INFO_HTML = YT_HTML.replace('"author":"채널A"}};', '"author":"채널A"},"microformat":{"playerMicroformatRenderer":{"publishDate":"2026-10-22T09:30:00+09:00"}}};')


def start_fake_sites(tmp_path: Path):
    """search.naver.com · n.news.naver.com · 보배드림 · 클리앙 · 뽐뿌 를 한 서버로 (Host 머리글로 나눔)."""
    from urllib.parse import parse_qs, urlparse
    cert, key = tmp_path / "sites-cert.pem", tmp_path / "sites-key.pem"
    subprocess.run(["openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1", "-subj", "/CN=fake",
                    "-keyout", str(key), "-out", str(cert)], check=True, capture_output=True)
    requests = []

    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            host = (self.headers.get("Host") or "").split(":")[0]
            requests.append(host + self.path)
            u = urlparse(self.path)
            q = parse_qs(u.query)
            ctype, body = "text/html; charset=utf-8", "<html><body></body></html>"
            if host == "search.naver.com":
                # '팰리세이드 전동시트'·'팰리세이드 결함' 검색에만 결과 (같은 기사가 두 검색어에 다 나옴 → 하나만)
                if q.get("query", [""])[0] in ("팰리세이드 전동시트", "팰리세이드 결함") and q.get("start", ["1"])[0] == "1":
                    body = NEWS_SEARCH
            elif host == "n.news.naver.com":
                body = NEWS_ARTICLE
            elif host == "www.bobaedream.co.kr":
                body = BOBAE_VIEW if u.path == "/view" else (BOBAE_LIST if q.get("page", ["1"])[0] == "1" else "<html></html>")
            elif host == "www.clien.net":
                if re.search(r"/service/board/\w+/\d+", u.path):
                    body = CLIEN_VIEW
                elif q.get("po", ["0"])[0] == "0":
                    body = CLIEN_NEWS_LIST if "/news" in u.path else CLIEN_LIST
            elif host == "www.ppomppu.co.kr":
                ctype = "text/html; charset=euc-kr"
                if "view.php" in u.path:
                    body = ppom_view(q.get("no", [""])[0], q.get("c_page", ["1"])[0])
                elif q.get("page", ["1"])[0] == "1":
                    body = PPOM_LIST
            data = body.encode("euc-kr" if "euc-kr" in ctype else "utf-8")
            self.send_response(200)
            if host == "www.ppomppu.co.kr":  # 실제 사이트처럼 다른 화면 안(틀)에 넣지 못하게
                self.send_header("X-Frame-Options", "SAMEORIGIN")
                self.send_header("Content-Security-Policy", "frame-ancestors 'self'")
            self.send_header("Content-Type", ctype)
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)

        def log_message(self, *args):
            pass

    server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    tls = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    tls.load_cert_chain(cert, key)
    server.socket = tls.wrap_socket(server.socket, server_side=True)
    server.requests = requests
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server


def test_lx3_news_community(tmp_path: Path):
    """언론(네이버 뉴스 검색: 네이버 뉴스·언론사 사이트 기사)·자동차 커뮤니티(게시판 목록) 게시물 찾기 → 엑셀 →
    댓글 수집(네이버 뉴스 댓글·답글, 커뮤니티 댓글: 뽐뿌 EUC-KR·댓글 여러 쪽·늦게 뜨는 댓글, 삭제 댓글 제외)."""
    server = start_fake_sites(tmp_path)
    port = server.server_address[1]
    hosts = ["search.naver.com", "n.news.naver.com", "www.bobaedream.co.kr", "www.clien.net", "www.ppomppu.co.kr"]
    with sync_playwright() as p:
        ctx = p.chromium.launch_persistent_context(
            str(tmp_path / "profile"), executable_path=CHROMIUM, headless=True, timezone_id="Asia/Seoul",
            args=[f"--disable-extensions-except={EXT_DIR}", f"--load-extension={EXT_DIR}",
                  "--host-resolver-rules=" + ", ".join(f"MAP {h} 127.0.0.1:{port}" for h in hosts),
                  "--no-proxy-server", "--ignore-certificate-errors"],
            accept_downloads=True)
        cbox_calls = []
        ctx.route("https://apis.naver.com/**", lambda route: (cbox_calls.append(route.request.url), route.fulfill(
            status=200, content_type="text/javascript; charset=utf-8", body=news_cbox(route.request.url))))
        ctx.route("https://www.youtube.com/**", lambda route: route.fulfill(
            status=200, content_type="application/json" if "/youtubei/" in route.request.url else "text/html",
            body=json.dumps(YT_PAGES.get(json.loads(route.request.post_data or "{}").get("continuation"), {}))
            if "/youtubei/" in route.request.url else YT_INFO_HTML))
        ctx.add_cookies(NAVER_LOGIN)  # 네이버 로그인된 상태 (로그인이 풀려 있으면 수집을 시작하지 않음)
        sw = ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event("serviceworker")
        ext = f"chrome-extension://{sw.url.split('/')[2]}"
        page = ctx.new_page()
        dialogs = []
        page.on("dialog", lambda d: (dialogs.append(d.message), d.accept()))
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(f"{ext}/lx3.html")

        # 기본 설정: 메인 6개 × 서브 7개 = 검색어 42개, 커뮤니티 게시판 4곳
        assert page.input_value("#mainKw") == "펠리세이드, 팰리세이드, LX3, 아이오닉9, 싼타페, MX5"
        assert page.input_value("#subKw") == "전동시트, 시트, 결함, 리콜, 시트리콜, 시트 결함, 시트 사망 사고"
        qs = page.evaluate("keywordQueries($('#mainKw').value, $('#subKw').value)")
        assert len(qs) == 42 and qs[0] == "펠리세이드 전동시트" and "MX5 시트 사망 사고" in qs
        assert page.input_value("#boards").split("\n") == [
            "https://www.bobaedream.co.kr/list?code=national", "https://www.clien.net/service/board/cm_car",
            "https://www.clien.net/service/board/news", "https://www.ppomppu.co.kr/zboard/zboard.php?id=car"]
        assert page.evaluate("matchesCombo('[펠리세이드] 2열 시트 끼임', '팰리세이드, 펠리세이드', '시트')")
        assert not page.evaluate("matchesCombo('팰리세이드 타이어', '팰리세이드', '시트, 결함')")

        # 언론·커뮤니티만, 검색어는 짧게 (메인 1 × 서브 2)
        page.locator("#settings > summary").click()
        page.uncheck("#chCafe")
        page.fill("#mainKw", "팰리세이드, 펠리세이드, 싼타페")
        page.locator("#mainKw").dispatch_event("change")
        page.fill("#subKw", "전동시트, 시트, 결함")
        page.locator("#subKw").dispatch_event("change")
        page.fill("#from", "2026-10-21T12:00")
        page.fill("#to", "2026-10-22T12:00")
        # 메인 3 × 서브 3 = 9개 검색어 중 2개만 결과가 있음 → 기간·중복을 걸러 언론 2건
        page.click("#search")
        page.locator("#summary", has_text="찾은 글").wait_for(timeout=240000)
        summary = page.inner_text("#summary")
        rows = page.locator("#results tbody tr")
        got = [(rows.nth(i).locator("td").nth(1).inner_text(), rows.nth(i).locator("td").nth(2).inner_text(),
                rows.nth(i).locator("td").nth(3).inner_text(), rows.nth(i).locator("td").nth(4).inner_text(),
                rows.nth(i).locator("input").is_checked()) for i in range(rows.count())]
        assert got == [
            # 언론: 네이버 뉴스 기사는 글을 열어 시간 확인(15:00), 언론사 사이트 기사는 날짜만 (iqfrm 주소 그대로)
            ("2026-10-21 15:00", "언론 · 연합뉴스", "팰리세이드 전동시트 끼임 사고 리콜", "https://n.news.naver.com/mnews/article/001/0000000001", True),
            ("2026-10-22", "언론 · 컨슈머치", "팰리세이드 2열 전동시트 결함 논란", "https://www.consumuch.com/news/articleView.html?idxno=79352&iqfrm=naver", True),
            # 커뮤니티: 게시판 순(보배드림 → 클리앙 → 뽐뿌) · 날짜순
            ("2026-10-21 16:20", "자동차 커뮤니티 · 보배드림", "싼타페 시트 결함 문의드립니다", "https://www.bobaedream.co.kr/view?code=national&No=2398545", True),
            ("2026-10-21 18:00", "자동차 커뮤니티 · 클리앙", "팰리세이드 전동시트 또 고장났네요", "https://www.clien.net/service/board/cm_car/111", True),
            # 제목엔 조합이 없지만 본문에 '팰리세이드 … 시트' → 글을 열어 확인해 넣음
            ("2026-10-22 06:00", "자동차 커뮤니티 · 뽐뿌", "원터치 폴딩 삭제 유지 후기", "https://www.ppomppu.co.kr/zboard/view.php?id=car&no=980170", True),
            ("2026-10-22 07:00", "자동차 커뮤니티 · 뽐뿌", "팰리세이드 전동시트 리콜 후기", "https://www.ppomppu.co.kr/zboard/view.php?id=car&no=980150", True),
            ("2026-10-22 08:00", "자동차 커뮤니티 · 뽐뿌", "[펠리세이드] 2열 시트 끼임 리콜 소식", "https://www.ppomppu.co.kr/zboard/view.php?id=car&no=980149", True),
        ], (got, summary, page.inner_text("#log"))
        assert "찾은 글 7개 (언론 2 · 자동차 커뮤니티 5 · 관련 글로 체크 7개)" in summary, summary
        assert "본문에 키워드" in rows.nth(4).inner_text()
        assert any("no=980171" in r for r in server.requests)  # 제목에 '팰리세이드'만 → 열어 봤지만 본문에 서브 키워드 없음 → 뺌
        assert not any("no=980172" in r for r in server.requests)  # 제목에 단서 없음 → 열지 않음
        assert "본문까지 본 글 2건 중 1건" in page.inner_text("#log"), page.inner_text("#log")
        assert "언론사 사이트 기사(네이버 댓글 없음)" in rows.nth(1).inner_text()
        news_q = [r for r in server.requests if r.startswith("search.naver.com")]
        assert len(news_q) == 9 and all("ds=2026.10.21" in r and "de=2026.10.22" in r and "sort=1" in r for r in news_q), news_q
        assert not any("/cm_car/112" in r for r in server.requests)  # 키워드 없는 글은 열지 않음
        assert not errors, errors

        # 유튜브 새 콘텐츠: 링크를 넣으면 제목·채널·게시일을 읽어 결과 표에 (언론 다음 자리) + 댓글 수집 목록에 자동 추가
        page.evaluate("youtube.length = 0; saveYoutube()")
        page.fill("#ytNew", "https://youtu.be/abcdefghijk 엉뚱한주소")
        page.click("#ytNewAdd")
        page.locator("#ytNewInfo", has_text="✔").wait_for(timeout=30000)
        assert "유튜브 영상 1개를 결과 표에 넣고 댓글 수집 유튜브 목록에도 추가했습니다" in page.inner_text("#ytNewInfo")
        assert page.input_value("#ytNew") == "엉뚱한주소"
        assert page.locator("#ytList li a").all_inner_texts() == ["https://www.youtube.com/watch?v=abcdefghijk"]
        r = rows.nth(2)
        assert [r.locator("td").nth(i).inner_text() for i in (1, 2, 3, 4)] == [
            "2026-10-22 09:30", "유튜브 · 채널A", "테스트 영상 {괄호}", "https://www.youtube.com/watch?v=abcdefghijk"] and r.locator("input").is_checked()
        page.fill("#ytNew", "https://www.youtube.com/watch?v=abcdefghijk")
        page.click("#ytNewAdd")  # 같은 영상은 한 번만
        page.locator("#ytNewInfo", has_text="새로 넣은 영상이 없습니다").wait_for(timeout=10000)
        assert rows.count() == 8 and page.locator("#ytList li").count() == 1

        # 엑셀: 채널·매체명·날짜·URL
        page.check("#separate")
        page.click("#saveList")
        with page.expect_download() as dl:
            take(page, "#getList")  # 준비되면 반짝이는 받기 버튼을 눌러 받음
        buzz = tmp_path / "buzz.xlsx"
        dl.value.save_as(buzz)
        ws = load_workbook(buzz).worksheets[0]
        vals = [r[1:7] for r in ws.iter_rows(min_row=4, values_only=True) if r[1]]
        assert [(v[0], v[1], v[2], v[3].date().isoformat(), v[5]) for v in vals] == [
            (1, "언론", "연합뉴스", "2026-10-21", "https://n.news.naver.com/mnews/article/001/0000000001"),
            (2, "언론", "컨슈머치", "2026-10-22", "https://www.consumuch.com/news/articleView.html?idxno=79352&iqfrm=naver"),
            (3, "유튜브", "채널A", "2026-10-22", "https://www.youtube.com/watch?v=abcdefghijk"),
            (4, "자동차 커뮤니티", "보배드림", "2026-10-21", "https://www.bobaedream.co.kr/view?code=national&No=2398545"),
            (5, "자동차 커뮤니티", "클리앙", "2026-10-21", "https://www.clien.net/service/board/cm_car/111"),
            (6, "자동차 커뮤니티", "뽐뿌", "2026-10-22", "https://www.ppomppu.co.kr/zboard/view.php?id=car&no=980170"),
            (7, "자동차 커뮤니티", "뽐뿌", "2026-10-22", "https://www.ppomppu.co.kr/zboard/view.php?id=car&no=980150"),
            (8, "자동차 커뮤니티", "뽐뿌", "2026-10-22", "https://www.ppomppu.co.kr/zboard/view.php?id=car&no=980149"),
        ], vals
        assert vals[2][4] == "테스트 영상 {괄호}"

        # 이미 파일에 있는 글: 같은 기사를 다른 주소 모양(sid·iqfrm 없음)으로 넣은 파일에 이어 쓰면 체크가 풀린다
        page.uncheck("#separate")
        old = tmp_path / "20261021_버즈량.xlsx"
        make_buzz_file(old)
        wb = load_workbook(old)
        ws = wb.worksheets[0]
        ws.append([None, 99, "언론", "연합뉴스", None, "예전에 넣은 기사", "https://n.news.naver.com/mnews/article/001/0000000001?sid=103"])
        ws.append([None, 100, "언론", "컨슈머치", None, "예전에 넣은 기사", "https://www.consumuch.com/news/articleView.html?idxno=79352"])
        ws.append([None, 101, "유튜브", "채널A", None, "예전에 넣은 영상", "https://youtu.be/abcdefghijk"])
        wb.save(old)
        page.set_input_files("#listFile", str(old))
        page.locator("#listFileInfo", has_text="✔").wait_for()
        assert [rows.nth(i).locator("input").is_checked() for i in range(3)] == [False, False, False]
        assert all("이미 파일에 있음" in rows.nth(i).inner_text() for i in range(3))
        page.set_input_files("#listFile", [])
        page.check("#separate")
        for i in range(3):
            rows.nth(i).locator("input").check()

        # 댓글 수집으로: 언론은 네이버 뉴스 기사만 (언론사 사이트 기사는 댓글이 없어 뺌)
        page.uncheck("#withYoutube")
        page.click("#toComments")
        page.wait_for_url("**/app.html")
        handoff = page.inner_text("#handoff")
        assert "언론 기사 1개, 커뮤니티 글 5개, 유튜브 영상 1개" in handoff and "언론사 자체 사이트 기사 1개는" in handoff, handoff
        assert page.input_value("#urls").split("\n") == [
            "https://n.news.naver.com/mnews/article/001/0000000001",
            "https://www.bobaedream.co.kr/view?code=national&No=2398545",
            "https://www.clien.net/service/board/cm_car/111",
            "https://www.ppomppu.co.kr/zboard/view.php?id=car&no=980170",
            "https://www.ppomppu.co.kr/zboard/view.php?id=car&no=980150",
            "https://www.ppomppu.co.kr/zboard/view.php?id=car&no=980149",
            "https://www.youtube.com/watch?v=abcdefghijk",  # 체크한 유튜브 새 콘텐츠도 댓글 수집 ('목록도 함께'는 끔)
        ]
        page.check("#separate")
        page.click("#start")
        with page.expect_download(timeout=240000) as dl:
            take(page, "#download")  # 준비되면 반짝이는 받기 버튼을 눌러 받음
        raw = tmp_path / "raw.xlsx"
        dl.value.save_as(raw)
        progress = page.inner_text("#progress")
        wb = load_workbook(raw)
        news_rows = [r for r in list(wb["언론"].values)[1:]]
        assert news_rows == [
            (1, "언론", "2026.10.21. 16:00", "리콜 빨리 해라", "https://n.news.naver.com/mnews/article/001/0000000001"),
            (2, "언론", "2026.10.21. 16:05", "답글도 모아요", "https://n.news.naver.com/mnews/article/001/0000000001"),
            (3, "언론", "2026.10.21. 17:30", "아이 키우는 집은 무섭겠다", "https://n.news.naver.com/mnews/article/001/0000000001"),
        ], (news_rows, progress)
        comm = [r for r in list(wb["자동차 커뮤니티"].values)[1:]]
        assert [(r[0], r[1], r[2], r[3]) for r in comm] == [
            (1, "보배드림", "2026.10.21. 17:00", "서비스센터 가 보세요"),
            (2, "보배드림", "2026.10.21. 17:10", "저도 같은 증상이에요"),
            (3, "클리앙", "2026.10.21. 18:30", "센터 예약하세요"),
            (4, "클리앙", "2026.10.21. 19:00", "리콜 대상인지 확인해 보세요"),
            # 화면이 열린 뒤 불러오는 댓글 → 보이지 않는 틀로 열어 읽음
            (5, "뽐뿌", "2026.10.22. 11:00", "늦게 뜨는 댓글 하나"),
            (6, "뽐뿌", "2026.10.22. 11:01", "늦게 뜨는 댓글 둘"),
            (7, "뽐뿌", "2026.10.22. 11:02", "늦게 뜨는 댓글 셋"),
            # 댓글 두 쪽 (EUC-KR) · 삭제된 댓글 제외
            (8, "뽐뿌", "2026.10.22. 09:01", "리콜 소식 반갑네요"),
            (9, "뽐뿌", "2026.10.22. 09:05", "끼임 사고 무섭다"),
            (10, "뽐뿌", "2026.10.22. 10:10", "둘째 쪽 댓글 하나"),
            (11, "뽐뿌", "2026.10.22. 10:20", "둘째 쪽 댓글 둘"),
        ], (comm, progress)
        assert comm[0][4] == "https://www.bobaedream.co.kr/view?code=national&No=2398545"
        assert comm[-1][4] == "https://www.ppomppu.co.kr/zboard/view.php?id=car&no=980149"
        assert any("parentCommentNo=1" in u for u in cbox_calls)  # 답글도 읽음
        summary = page.inner_text("#summary")
        assert "언론 3개 추가" in summary and "자동차 커뮤니티 11개 추가" in summary, summary
        assert [r[3] for r in list(wb["유튜브"].values)[1:]] == ["좋아요", "답글이에요", "멋져요", "마지막"]
        assert not errors, errors
        ctx.close()
    server.shutdown()


def test_lx3_auto(tmp_path: Path):
    """자동 수집 ('온라인 오전 일일동향'과 같은 방식): 평일 정해진 시각 예약(휴일 건너뜀), 지난번 저장 이후를 이어서 모으는 기간,
    열어 둔 화면에서 lx3.html?auto=1 → 게시물 찾기까지 하고 알림 → 담당자가 고르고 엑셀 받기 → 댓글 수집."""
    from datetime import timedelta
    now = datetime.now(ZoneInfo("Asia/Seoul"))
    end = now.replace(hour=11, minute=30, second=0, microsecond=0)
    post_at = (end - timedelta(hours=1)).strftime("%Y-%m-%d %H:%M:00")  # 오늘 기간 안
    clien_list = ('<html><body><div class="list_item"><a href="/service/board/cm_car/777">팰리세이드 시트 리콜 받았어요</a>'
                  f'<span class="timestamp">{post_at}</span></div></body></html>')
    clien_view = (f'<html><body><div class="post_author"><span class="view_count date">{post_at}</span></div>'
                  f'<div class="comment_row"><div class="comment_view">저도 받았습니다</div><span class="timestamp">{post_at}</span></div></body></html>')
    with sync_playwright() as p:
        ctx = p.chromium.launch_persistent_context(
            str(tmp_path / "profile"), executable_path=CHROMIUM, headless=True, timezone_id="Asia/Seoul",
            args=[f"--disable-extensions-except={EXT_DIR}", f"--load-extension={EXT_DIR}", "--no-proxy-server"],
            accept_downloads=True)
        ctx.route("https://www.clien.net/**", lambda route: route.fulfill(
            status=200, content_type="text/html; charset=utf-8",
            body=clien_view if "/cm_car/777" in route.request.url else (clien_list if "po=0" in route.request.url else "<html></html>")))
        ctx.route("https://www.youtube.com/**", lambda route: route.fulfill(
            status=200, content_type="application/json" if "/youtubei/" in route.request.url else "text/html",
            body=json.dumps(YT_PAGES.get(json.loads(route.request.post_data or "{}").get("continuation"), {}))
            if "/youtubei/" in route.request.url else YT_INFO_HTML))
        ctx.add_cookies(NAVER_LOGIN)  # 네이버 로그인된 상태 (로그인이 풀려 있으면 수집을 시작하지 않음)
        sw = ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event("serviceworker")
        ext = f"chrome-extension://{sw.url.split('/')[2]}"

        # 예약: 평일 11:30, 주말·공휴일은 건너뜀 (금요일 오후 → 월요일, 한글날(금) 전날 오후 → 그다음 월요일)
        # (백그라운드는 이 PC 시간대로 계산: 테스트 브라우저의 백그라운드 시간대 그대로 넣음)
        nxt = lambda when: sw.evaluate(f"nextAutoRun({{ time: '11:30', extra: new Set() }}, new Date('{when}')).toString()")
        assert "Nov 02 2026 11:30" in nxt("2026-10-30T12:00:00")
        assert "Oct 12 2026 11:30" in nxt("2026-10-08T15:00:00")
        assert "Oct 29 2026 11:30" in nxt("2026-10-29T08:00:00")
        assert "Oct 22 2026 11:30" in sw.evaluate("nextAutoRun({ time: '11:30', extra: parseExtraHolidays('2026-10-21') }, new Date('2026-10-20T12:00:00')).toString()")
        # 주말도 고르면 토요일에도 · 공휴일은 '휴일에도 수집'을 켰을 때만 (10-09 한글날 금요일)
        wk = lambda opt, when: sw.evaluate(f"nextAutoRun({{ time: '11:30', extra: new Set(), {opt} }}, new Date('{when}')).toString()")
        assert "Oct 31 2026 11:30" in wk("days: [0, 1, 2, 3, 4, 5, 6]", "2026-10-30T12:00:00")
        assert "Oct 10 2026 11:30" in wk("days: [0, 1, 2, 3, 4, 5, 6]", "2026-10-08T15:00:00")
        assert "Oct 09 2026 11:30" in wk("days: [0, 1, 2, 3, 4, 5, 6], holidays: true", "2026-10-08T15:00:00")
        assert "Nov 02 2026 11:30" in wk("days: [1, 3]", "2026-10-29T12:00:00")
        # 화면 설정 → 저장 (수집 요일·휴일)
        page0 = ctx.new_page()
        page0.goto(f"{ext}/lx3.html")
        page0.evaluate("lx3Init")
        assert [page0.is_checked(f"#autoDays input[data-day='{d}']") for d in range(7)] == [False, True, True, True, True, True, False]
        page0.locator("#settings > summary").click()
        page0.check("#autoDays input[data-day='6']")
        page0.check("#autoHolidays")
        page0.wait_for_function("chrome.storage.local.get('lx3Auto').then((s) => s.lx3Auto && s.lx3Auto.holidays)")
        saved = page0.evaluate("chrome.storage.local.get('lx3Auto').then((s) => s.lx3Auto)")
        assert sorted(saved["days"]) == [1, 2, 3, 4, 5, 6] and saved["holidays"], saved
        assert "월·화·수·목·금·토" in page0.inner_text("#autoInfo") and "공휴일·추가 휴일에도" in page0.inner_text("#autoInfo")
        page0.evaluate("chrome.storage.local.remove('lx3Auto')")
        page0.close()
        assert sw.evaluate("chrome.alarms.get('lx3-auto').then((a) => !!a)")
        # 오늘 이미 했으면(게시물 리스트를 오늘 기준 시각까지 저장) 다시 하지 않음 · 수집 중이면 미룸
        assert not sw.evaluate("autoDoneToday({ endTime: '11:30' }, new Date())")
        sw.evaluate("chrome.storage.local.set({ lx3LastRangeEnd: atTime(new Date(), '11:30').getTime() })")
        assert sw.evaluate("autoDoneToday({ endTime: '11:30' }, new Date())")
        sw.evaluate("chrome.storage.local.remove(['lx3LastRangeEnd', 'lx3LastAutoRun'])")
        assert not sw.evaluate("lx3Busy()")
        sw.evaluate("self.__notes = []; chrome.notifications.create = (o) => { self.__notes.push(o); }")

        page = ctx.new_page()
        downloads = []
        page.on("download", lambda d: downloads.append(d))
        dialogs = []
        page.on("dialog", lambda d: (dialogs.append(d.message), d.accept()))
        page.goto(f"{ext}/lx3.html")
        page.evaluate("chrome.storage.local.set({ lx3RunBeat: Date.now() })")
        assert sw.evaluate("lx3Busy()")  # LX3 화면이 수집 중 신호를 남기고 있으면 자동 수집을 미룸
        page.evaluate("chrome.storage.local.remove('lx3RunBeat')")
        # 기간: 지난번 저장 이후 이어서 (휴일·못 돌린 날 포함), 7일 넘게 비었으면 기본(직전 근무일부터)
        rng = lambda now_s, last_s: page.evaluate(
            f"(() => {{ const r = autoRange(new Date('{now_s}'), {('new Date(%r).getTime()' % last_s) if last_s else 0}); return [toLocalInput(r.from), toLocalInput(r.to)]; }})()")
        assert rng("2026-10-19T09:00:00+09:00", "2026-10-16T11:30:00+09:00") == ["2026-10-16T11:30", "2026-10-19T11:30"]  # 월: 금 11:30부터
        assert rng("2026-10-21T11:30:00+09:00", "2026-10-19T11:30:00+09:00") == ["2026-10-19T11:30", "2026-10-21T11:30"]  # 화요일 못 돌림 → 월부터
        assert rng("2026-10-21T11:30:00+09:00", "2026-10-01T11:30:00+09:00") == ["2026-10-20T11:30", "2026-10-21T11:30"]  # 7일 넘게 → 기본
        assert rng("2026-10-21T11:30:00+09:00", None) == ["2026-10-20T11:30", "2026-10-21T11:30"]
        assert "자동 수집: 평일(월~금) 오전 11:30" in page.inner_text("#autoInfo")

        # 커뮤니티(클리앙 자동차당)만 자동 수집 → 게시물 찾기까지만 하고 알림 (고르기·엑셀·댓글은 담당자가 직접)
        page.evaluate("""chrome.storage.local.set({ lx3Channels: { cafe: false, news: false, community: true },
          lx3Boards: ['https://www.clien.net/service/board/cm_car'], lx3MainKw: '팰리세이드', lx3SubKw: '시트',
          lx3Youtube: ['https://www.youtube.com/watch?v=abcdefghijk'] })""")
        page.goto(f"{ext}/lx3.html?auto=1")
        page.locator("#summary", has_text="자동 수집: 게시물 1건을 찾았습니다").wait_for(timeout=120000)
        assert page.url.endswith("/lx3.html")  # 새로고침해도 다시 자동 수집되지 않게 주소에서 auto 를 뺌 · 댓글 수집 화면으로 넘어가지 않음
        assert not downloads and not dialogs, (len(downloads), dialogs)
        rows = page.locator("#results tbody tr")
        assert rows.count() == 1 and rows.nth(0).locator("input").is_checked()
        assert "수집 기록:" in page.locator("#runSelect option:checked").inner_text()  # 찾은 결과는 수집 기록으로
        for _ in range(20):
            notes = [n for n in sw.evaluate("self.__notes") if isinstance(n, dict) and "LX3" in n.get("title", "")]
            if notes:
                break
            page.wait_for_timeout(300)
        assert notes and notes[0]["title"] == "LX3 자동 수집: 게시물 찾기 완료" and "엑셀 받기" in notes[0]["message"], notes
        # 담당자가 확인 → 엑셀 받기 → 댓글 수집
        page.click("#saveList")
        with page.expect_download() as dl:
            take(page, "#getList")  # 준비되면 반짝이는 받기 버튼을 눌러 받음
        buzz = tmp_path / "auto_buzz.xlsx"
        dl.value.save_as(buzz)
        vals = [r[1:7] for r in load_workbook(buzz).worksheets[0].iter_rows(min_row=4, values_only=True) if r[1]]
        assert [(v[1], v[2], v[5]) for v in vals] == [("자동차 커뮤니티", "클리앙", "https://www.clien.net/service/board/cm_car/777")], vals
        # 다음 자동 수집은 이번 기간 끝(오늘 11:30)부터 (아직 오지 않은 시각이면 기록하지 않음)
        page.locator("#saveInfo", has_text="✔").wait_for()
        got_end = page.evaluate("chrome.storage.local.get('lx3LastRangeEnd').then((x) => x.lx3LastRangeEnd || null)")
        assert got_end == (int(end.timestamp() * 1000) if datetime.now(ZoneInfo("Asia/Seoul")) >= end else None), got_end
        page.click("#toComments")
        page.wait_for_url("**/app.html")
        page.click("#start")
        with page.expect_download(timeout=120000) as dl:
            take(page, "#download")  # 준비되면 반짝이는 받기 버튼을 눌러 받음
        raw = tmp_path / "auto_raw.xlsx"
        dl.value.save_as(raw)
        wb = load_workbook(raw)
        assert [r[3] for r in list(wb["자동차 커뮤니티"].values)[1:]] == ["저도 받았습니다"]
        assert [r[3] for r in list(wb["유튜브"].values)[1:]] == ["좋아요", "답글이에요", "멋져요", "마지막"]

        # 자동 수집 시각: 열어 둔 화면이 있으면 새 탭을 열지 않고 그 화면에서 시작 (찾을 곳·영상이 없게 해서 바로 끝나게)
        page.goto(f"{ext}/lx3.html")
        page.evaluate("lx3Init")
        page.evaluate("chrome.storage.local.set({ lx3Channels: { cafe: false, news: false, community: false }, lx3Youtube: [] })")
        before = len(ctx.pages)
        tab_id = sw.evaluate("openAutoTab()")
        page.locator("#summary", has_text="자동 수집").wait_for(timeout=60000)  # 그 화면에서 자동 수집 시작
        assert len(ctx.pages) == before, [p.url for p in ctx.pages]
        assert tab_id == sw.evaluate("lx3Tabs().then((t) => t[0].id)")
        ctx.close()


def test_lx3_accumulate(tmp_path: Path):
    """수집 기록에 이어서 ('온라인 오전 일일동향'처럼): 찾기 결과는 끝날 때마다 '이어서 작성' 목록에 수집 기록으로 자동 저장.
    엑셀을 받지 않고 토·일·월 사흘을 이어 찾아 근무일에 한 파일로 저장하고, 그 전체를 댓글 수집으로."""
    posts = [("901", "팰리세이드 시트 토요일 글", "2026-10-31 10:00:00"),
             ("902", "팰리세이드 시트 일요일 글", "2026-11-01 15:00:00"),
             ("903", "팰리세이드 시트 월요일 글", "2026-11-02 09:00:00")]
    clien_list = "<html><body>" + "".join(
        f'<div class="list_item"><a href="/service/board/cm_car/{no}">{t}</a><span class="timestamp">{d}</span></div>' for no, t, d in posts) + "</body></html>"
    with sync_playwright() as p:
        ctx = p.chromium.launch_persistent_context(
            str(tmp_path / "profile"), executable_path=CHROMIUM, headless=True, timezone_id="Asia/Seoul",
            args=[f"--disable-extensions-except={EXT_DIR}", f"--load-extension={EXT_DIR}", "--no-proxy-server"], accept_downloads=True)
        ctx.route("https://www.clien.net/**", lambda route: route.fulfill(
            status=200, content_type="text/html; charset=utf-8", body=clien_list if "po=0" in route.request.url else "<html></html>"))
        ctx.add_cookies(NAVER_LOGIN)  # 네이버 로그인된 상태 (로그인이 풀려 있으면 수집을 시작하지 않음)
        sw = ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event("serviceworker")
        ext = f"chrome-extension://{sw.url.split('/')[2]}"
        page = ctx.new_page()
        page.on("dialog", lambda d: d.accept())
        page.goto(f"{ext}/lx3.html")
        page.evaluate("""chrome.storage.local.set({ lx3Channels: { cafe: false, news: false, community: true },
          lx3Boards: ['https://www.clien.net/service/board/cm_car'], lx3MainKw: '팰리세이드', lx3SubKw: '시트', lx3Youtube: [] })""")
        page.reload()
        page.evaluate("lx3Init")
        rows = page.locator("#results tbody tr")
        titles = lambda: [rows.nth(i).locator("td").nth(3).inner_text() for i in range(rows.count())]

        def find(frm, to):
            page.fill("#from", frm)
            page.fill("#to", to)
            page.click("#search")
            page.locator("#summary", has_text="찾은 글").wait_for(timeout=60000)

        sel_text = lambda: page.locator("#runSelect option:checked").inner_text()
        # 토요일: 찾기만 (엑셀 안 받음) → '이어서 작성' 목록에 수집 기록으로 자동 저장
        assert page.locator("#runSelect option").count() == 1 and sel_text().startswith("없음")
        find("2026-10-30T11:30", "2026-10-31T11:30")
        assert titles() == ["팰리세이드 시트 토요일 글"]
        assert "수집 기록:" in sel_text() and "2026-10-30 11:30~2026-10-31 11:30 · 1건" in sel_text(), sel_text()
        # 일요일: 날짜가 바뀌어 다시 열면 결과 표는 비지만, 토요일 기록이 미리 골라져 있고 시작은 토요일 찾기 끝부터
        page.evaluate("chrome.storage.local.get('lx3Last').then(({ lx3Last }) => chrome.storage.local.set({ lx3Last: { ...lx3Last, at: Date.now() - 86400000 } }))")
        page.reload()
        page.evaluate("lx3Init")
        assert rows.count() == 0 and "날짜가 바뀌어" in page.inner_text("#summary")
        assert "1건" in sel_text() and "기존 1건 뒤에 이어서 작성합니다" in page.inner_text("#runInfo")
        assert page.input_value("#from") == "2026-10-31T11:30"
        find("2026-10-31T11:30", "2026-11-01T23:00")
        assert titles() == ["팰리세이드 시트 토요일 글", "팰리세이드 시트 일요일 글"]
        assert "고른 수집 기록(1건)에 이어서 찾습니다" in page.inner_text("#log")
        assert "2026-10-30 11:30~2026-11-01 23:00 · 2건" in sel_text(), sel_text()  # 합본 기록
        assert page.locator("#runSelect option").count() == 3  # 없음 + 토요일 기록 + 합본
        # 월요일(근무일): 이어서 찾고 → 사흘치를 한 파일로
        page.reload()  # (테스트는 미래 날짜라 시작 칸 자동 맞춤 대신 직접 넣음 — 실제로는 지난 찾기 끝이 늘 지금보다 앞)
        page.evaluate("lx3Init")
        assert "2건" in sel_text()
        find("2026-11-01T23:00", "2026-11-02T11:30")
        assert titles() == ["팰리세이드 시트 토요일 글", "팰리세이드 시트 일요일 글", "팰리세이드 시트 월요일 글"]
        page.click("#selAll")  # (테스트 제목엔 관련 단어가 없어 체크가 풀려 있음)
        page.click("#saveList")
        with page.expect_download() as dl:
            take(page, "#getList")  # 준비되면 반짝이는 받기 버튼을 눌러 받음
        out = tmp_path / "three_days.xlsx"
        dl.value.save_as(out)
        page.locator("#saveInfo", has_text="✔").wait_for()
        vals = [r[6] for r in load_workbook(out).worksheets[0].iter_rows(min_row=4, values_only=True) if r[1]]
        assert vals == [f"https://www.clien.net/service/board/cm_car/{no}" for no, _, _ in posts], vals
        assert sel_text().startswith("없음")  # 최종 저장하면 다음 찾기는 새로
        assert any("3건 · 엑셀 저장함" in t for t in page.locator("#runSelect option").all_inner_texts())
        # 그 전체를 댓글 수집으로
        page.click("#toComments")
        page.wait_for_url("**/app.html")
        assert page.input_value("#urls").split("\n") == [f"https://www.clien.net/service/board/cm_car/{no}" for no, _, _ in posts]
        # 최종 저장 뒤 다음 찾기는 새로 시작 (사흘치는 다시 안 붙음)
        page.goto(f"{ext}/lx3.html")
        page.evaluate("lx3Init")
        find("2026-11-02T11:30", "2026-11-03T11:30")
        assert rows.count() == 0

        # '선택 반전 삭제': 체크하지 않은 글을 지워 체크한 글만 남김 / '결과 비우기' / 날짜가 바뀌면 지난 결과 표를 비움
        put = """() => { items = [1, 2, 3].map((n) => ({ key: 'k' + n, channel: '자동차 커뮤니티', media: '클리앙', url: 'https://www.clien.net/service/board/cm_car/80' + n,
          title: '글 ' + n, text: '', date: new Date(2026, 10, 2, 9, n), hasTime: true, checked: n !== 2, related: true, note: '', dup: false }));
          renderResults(); return saveLast(); }"""
        page.evaluate(put)
        assert page.inner_text("#invertDelete") == "선택 반전 삭제 (1개)"
        page.click("#invertDelete")
        assert titles() == ["글 1", "글 3"]
        page.click("#clearResults")
        assert rows.count() == 0 and page.is_hidden("#resultBox")
        page.evaluate(put)
        page.evaluate("chrome.storage.local.get('lx3Last').then(({ lx3Last }) => chrome.storage.local.set({ lx3Last: { ...lx3Last, at: Date.now() - 86400000 } }))")
        page.reload()
        page.evaluate("lx3Init")
        assert rows.count() == 0 and "날짜가 바뀌어 지난 결과 표" in page.inner_text("#summary")
        ctx.close()


def test_retry_keeps_other_comments(tmp_path: Path):
    """실패한 글만 다시 수집해도 오늘 파일에 이어 쓴다: 유튜브 시트는 다시 수집한 영상만 바뀌고 나머지 영상·동호회 댓글은 그대로."""
    import base64
    server = start_fake_cafe(tmp_path)
    port = server.server_address[1]
    raw = tmp_path / "20261030_raw.xlsx"
    make_template(raw)
    with sync_playwright() as p:
        ctx = p.chromium.launch_persistent_context(
            str(tmp_path / "profile"), executable_path=CHROMIUM, headless=True, timezone_id="Asia/Seoul",
            args=[f"--disable-extensions-except={EXT_DIR}", f"--load-extension={EXT_DIR}",
                  f"--host-resolver-rules=MAP cafe.naver.com 127.0.0.1:{port}", "--no-proxy-server", "--ignore-certificate-errors"],
            accept_downloads=True)
        down = {"on": True}  # 켜져 있으면 영상 abcdefghijk 만 접속 실패
        ctx.route("https://www.youtube.com/**", lambda route: route.fulfill(status=503, body="")
                  if down["on"] and "abcdefghijk" in route.request.url else route.fulfill(
            status=200, content_type="application/json" if "/youtubei/" in route.request.url else "text/html",
            body=json.dumps(YT_PAGES.get(json.loads(route.request.post_data or "{}").get("continuation"), {}))
            if "/youtubei/" in route.request.url else YT_HTML))
        ctx.add_cookies(NAVER_LOGIN)  # 네이버 로그인된 상태 (로그인이 풀려 있으면 수집을 시작하지 않음)
        sw = ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event("serviceworker")
        ext = f"chrome-extension://{sw.url.split('/')[2]}"
        page = ctx.new_page()
        page.on("dialog", lambda d: d.accept())
        page.goto(f"{ext}/db.html")
        page.evaluate("async (b) => { const bytes = Uint8Array.from(atob(b), (c) => c.charCodeAt(0)); "
                      "await dbSaveDay('raw', '20261030', '20261030_raw.xlsx', bytes, 'upload', ''); }",
                      base64.b64encode(raw.read_bytes()).decode())
        page.goto(f"{ext}/app.html")
        page.wait_for_timeout(1500)
        page.fill("#urls", "https://cafe.naver.com/mycafe/789\nhttps://youtu.be/zzzzzzzzzzz\nhttps://youtu.be/abcdefghijk")
        page.click("#start")
        with page.expect_download(timeout=120000):
            take(page, "#download")  # 준비되면 반짝이는 받기 버튼을 눌러 받음
        page.locator("#retryFailed", has_text="실패한 1개 다시 수집").wait_for(timeout=20000)
        down["on"] = False
        page.click("#retryFailed")
        with page.expect_download(timeout=120000) as dl:
            take(page, "#download")  # 준비되면 반짝이는 받기 버튼을 눌러 받음
        out = tmp_path / "retried.xlsx"
        dl.value.save_as(out)
        wb = load_workbook(out)
        assert [r[3] for r in list(wb["동호회"].values)[1:]] == ["예전 댓글", "첫 댓글", "답글", "둘째 페이지"]
        assert [(r[3], r[4][-11:]) for r in list(wb["유튜브"].values)[1:]] == [
            ("좋아요", "zzzzzzzzzzz"), ("답글이에요", "zzzzzzzzzzz"), ("멋져요", "zzzzzzzzzzz"), ("마지막", "zzzzzzzzzzz"),
            ("좋아요", "abcdefghijk"), ("답글이에요", "abcdefghijk"), ("멋져요", "abcdefghijk"), ("마지막", "abcdefghijk")]
        assert [r[0] for r in list(wb["유튜브"].values)[1:]] == list(range(1, 9))  # 연번 다시 매김
        page.locator("#summary", has_text="유튜브 영상 1개 다시 수집 (나머지 영상은 그대로").wait_for(timeout=10000)
        assert page.is_hidden("#failBox")
        ctx.close()
    server.shutdown()


def test_lx3_daily_yellow(tmp_path: Path):
    """오전 일일동향 엑셀(그 프로그램이 만든 양식 그대로)의 노란색 시트 글(LX3·ME1·MX5·JX)은 LX3 결과 표에 반드시 들어간다.
    글을 열어 실제 주소(naver.me 풀기)·제목·작성 시간을 확인 → 기간 밖은 빼고, 이미 찾은 글이면 체크만(중복 없이),
    매체명은 동호회 목록의 카페 이름. 노란색 아닌 글은 넣지 않음. 찾기 처음에 폴더의 그 기간 파일을 읽음."""
    daily = Path(__file__).parent / "fixtures" / "261110_차종별 온라인 동향_통합.xlsx"
    with sync_playwright() as p:
        ctx = p.chromium.launch_persistent_context(
            str(tmp_path / "profile"), executable_path=CHROMIUM, headless=True, timezone_id="Asia/Seoul",
            args=[f"--disable-extensions-except={EXT_DIR}", f"--load-extension={EXT_DIR}"])
        ctx.add_cookies(NAVER_LOGIN)  # 네이버 로그인된 상태 (로그인이 풀려 있으면 수집을 시작하지 않음)
        sw = ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event("serviceworker")
        ext = f"chrome-extension://{sw.url.split('/')[2]}"
        page = ctx.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(f"{ext}/lx3.html")
        page.evaluate("lx3Init")
        # 글 열기는 흉내 (카페 글: 짧은 주소 → 실제 주소·제목·시간, 커뮤니티 글: 제목·시간)
        page.evaluate("""() => {
          CAFE_ARTICLE_DELAY[0] = CAFE_ARTICLE_DELAY[1] = 0; NEWS_DELAY[0] = NEWS_DELAY[1] = 0;
          const realFetch = window.fetch;  // naver.me 짧은 주소 풀기 흉내 (주소 이동)
          window.fetch = async (u, o) => /naver[.]me[/]/.test(String(u))
            ? Object.defineProperty(new Response('ok'), 'url', { value: 'https://cafe.naver.com/tobloomer/228519' }) : realFetch(u, o);
          window.opened = [];
          readArticleTime = async (url) => {
            opened.push(url);
            if (url.includes('tobloomer/228519')) return { found: true, dateText: '2026.11.10. 08:37', href: 'https://cafe.naver.com/f-e/cafes/222/articles/228519',
              title: '팰리세이드는 시트땜에 한번씩 열받는 차다', cafeName: '팰리세이드 오너스 클럽', hints: [] };
            if (url.includes('ioniq9owners/1')) return { found: true, dateText: '2026.11.01. 10:00', href: url, title: '예전 글', hints: [] };
            if (url.includes('santafeclub/77')) return { found: true, dateText: '2026.11.09. 15:20', href: 'https://cafe.naver.com/f-e/cafes/333/articles/77',
              title: '싼타페 2열 시트 리콜 받았어요', cafeName: '싼타페 동호회', hints: [{ strong: ['santafeclub'] }] };
            return { found: false };
          };
          fetchDocument = async (url) => new DOMParser().parseFromString(
            '<html><head><meta property="og:title" content="보배 3열 시트 리콜 문의글"><title>x</title></head><body><span class="countGroup">2026.11.09 21:05</span></body></html>', 'text/html');
          cafeNames['222'] = '팰리세이드 오너스 클럽'; cafeSlugs['222'] = 'tobloomer';
          // 검색으로 이미 찾았지만 체크되지 않은 같은 글 + 예전 버전이 짧은 주소로 넣었던 일일동향 글(지우고 다시 확인)
          items = [
            { key: '222/228519', cafeId: '222', cafeIndex: 0, articleId: '228519', slug: '', title: '팰리세이드는 시트땜에 한번씩 열받는 차다', text: '',
              date: new Date(2026, 10, 10, 8, 37), hasTime: true, ambiguous: false, checked: false, related: false, note: '', dup: false },
            { key: 'naver.me/x0ovxzx9', channel: '자동차 커뮤니티', media: '팰리세이드 피플', url: 'https://naver.me/x0OVXZx9', title: '업데이트 관련 의견',
              date: new Date(2026, 10, 10), checked: true, related: true, note: '오전 일일동향 노란색 글', dup: false, daily: true },
          ];
          renderResults(); }""")
        # 결과 표는 11-09 11:30 ~ 11-10 11:30 을 찾은 것 · 시작·끝 칸은 이어 찾기용(11:30~11:39)이어도 결과 표 기간 전체로 판단
        page.evaluate("lastRange = { from: '2026-11-09T11:30', to: '2026-11-10T11:30' }")
        page.fill("#from", "2026-11-10T11:30")
        page.fill("#to", "2026-11-10T11:39")
        page.set_input_files("#dailyFiles", str(daily))
        page.locator("#dailyInfo", has_text="✔").wait_for()
        info = page.inner_text("#dailyInfo")
        # 11-01 글(기간 밖)은 글을 열기 전에 게시일로 뺌
        assert "노란색 시트 글 3개 확인" in info and "새로 넣음 2개" in info and "이미 찾은 글 체크 1개" in info, info
        assert not page.evaluate("opened.some((u) => u.includes('ioniq9owners'))")
        got = page.evaluate("""() => items.map((x) => ({ url: isCafeItem(x) ? articleUrl(x) : x.url, checked: x.checked, ch: x.channel || '동호회',
          name: isCafeItem(x) ? cafeNames[x.cafeId] || x.media || x.cafeId : x.media, title: x.title, date: x.date ? x.date.toISOString() : null, note: x.note }))""")
        assert len(got) == 3, got  # 예전 짧은 주소 글은 빠지고, 같은 글은 한 줄
        assert got[0]["url"] == "https://cafe.naver.com/tobloomer/228519" and got[0]["checked"] and "일일동향" in got[0]["note"], got
        bobae = next(g for g in got if "bobaedream" in g["url"])
        assert bobae["checked"] and bobae["ch"] == "자동차 커뮤니티" and bobae["name"] == "보배드림" and bobae["title"] == "보배 3열 시트 리콜 문의글", bobae
        assert bobae["date"] == "2026-11-09T12:05:00.000Z", bobae
        santa = next(g for g in got if "santafeclub" in g["url"] or "/333/" in g["url"])
        assert santa["url"] == "https://cafe.naver.com/santafeclub/77" and santa["name"] == "싼타페 동호회" and santa["title"] == "싼타페 2열 시트 리콜 받았어요", santa
        assert not any("ioniq9owners" in g["url"] or "palisadepeople/556" in g["url"] for g in got), got
        # 같은 파일을 다시 넣어도 두 번 들어가지 않음
        page.evaluate("document.querySelector('#dailyInfo').textContent = ''")
        page.set_input_files("#dailyFiles", str(daily))
        page.locator("#dailyInfo", has_text="새로 넣음 2개").wait_for()
        assert page.evaluate("items.length") == 3
        # 예전 방식으로 들어간 일일동향 글(짧은 주소·주요 내용 제목)은 화면을 열 때 파일 없이 다시 확인
        page.evaluate("""async () => {
          items.push({ key: 'naver.me/abc123', channel: '자동차 커뮤니티', media: '팰리세이드 피플', url: 'https://naver.me/abc123', title: '업데이트 관련 의견',
            text: '업데이트 관련 의견', date: new Date(2026, 10, 10), checked: true, related: true, note: '오전 일일동향 노란색 글 (제목 칸은 일일동향 주요 내용)', dup: false, daily: true });
          lastRange = { from: '2026-11-09T11:30', to: '2026-11-10T11:30' };
          await fixOldDaily(); }""")
        assert page.evaluate("items.length") == 3 and not page.evaluate("items.some((x) => (x.url || '').includes('naver.me'))")
        # raw data 양식(연번 열 · 현대자동차/제네시스 시트 · 몇 달 치 누적)에 엑셀에서 테마 색(황금색 밝게)으로 칠한 노란색도 읽음,
        # 게시일이 찾는 기간인 행만
        from openpyxl import Workbook as _Wb
        from openpyxl.styles import PatternFill as _Fill
        from openpyxl.styles.colors import Color as _Color
        rawwb = _Wb()
        ws = rawwb.active
        ws.title = "현대자동차"
        ws.append(["연번", "커뮤니티명", "차종", "게시일", "구분", "게시글 위치", "주요 내용"])
        ws.append([1, "팰리세이드 피플", "LX3", date(2026, 9, 1), "품질", "https://cafe.naver.com/palisadepeople/1", "예전 시트 리콜 글"])
        ws.append([2, "팰리세이드 피플", "LX3", date(2026, 11, 10), "품질", "https://cafe.naver.com/palisadepeople/2", "시트 리콜 의견"])
        ws.append([3, "팰리세이드 피플", "LX3", date(2026, 11, 10), "품질", "https://cafe.naver.com/palisadepeople/3", "노란색 아님"])
        gold = _Fill(fill_type="solid", fgColor=_Color(theme=7, tint=0.5999))
        for r in (2, 3):
            ws.cell(r, 7).fill = gold
        ws2 = rawwb.create_sheet("제네시스")
        ws2.append(["연번", "커뮤니티명", "차종", "게시일", "구분", "게시글 위치", "주요 내용"])
        ws2.append([1, "GV80 오너스", "JX PE", date(2026, 11, 9), "품질", "https://cafe.naver.com/gv80owners/9", "2열 시트 끼임"])
        ws2.cell(2, 7).fill = _Fill(fill_type="solid", fgColor="FFFFFF00")
        rawpath = tmp_path / "261110_차종별 온라인 동향 raw data.xlsx"
        rawwb.save(rawpath)
        # 지금 엑셀 기본 테마처럼 accent4 = 황금색(FFC000) (openpyxl 기본 테마는 예전 엑셀 색)
        import zipfile as _zf
        src = _zf.ZipFile(rawpath)
        files = {n: src.read(n) for n in src.namelist()}
        src.close()
        files["xl/theme/theme1.xml"] = re.sub(rb"(<a:accent4>\s*<a:srgbClr val=\")[0-9A-Fa-f]{6}", rb"\1FFC000", files["xl/theme/theme1.xml"])
        with _zf.ZipFile(rawpath, "w") as out:
            for n, b in files.items():
                out.writestr(n, b)
        rb64 = base64.b64encode(rawpath.read_bytes()).decode()
        got = page.evaluate("""async (b64) => {
          const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
          const rows = await dailyRowsFromFiles([new File([bytes], '261110_차종별 온라인 동향 raw data.xlsx')],
            { from: new Date(2026, 10, 9, 11, 30), to: new Date(2026, 10, 10, 11, 30) });
          return rows.map((r) => r.url); }""", rb64)
        assert sorted(got) == ["https://cafe.naver.com/gv80owners/9", "https://cafe.naver.com/palisadepeople/2"], got
        # 담당자 엑셀 양식(머리글 이름이 달라도 · 차종별 시트라 차종 열이 없어도 · 링크가 하이퍼링크로만 걸려도)
        dwb = _Wb()
        d1 = dwb.active
        d1.title = "LX3"
        d1.append(["No", "카페명", "작성일", "제목", "링크", "주요내용", "보고"])
        d1.append([1, "팰리세이드 피플", "11월 10일", "2열 시트 리콜 받았는데", "바로가기", "시트 리콜 불만", "+"])
        d1.cell(2, 5).hyperlink = "https://cafe.naver.com/palisadepeople/77"
        d1.cell(2, 6).fill = _Fill(fill_type="solid", fgColor="FFFFFF00")
        d1.append([2, "팰리세이드 피플", "11월 10일", "엔진 소음", "https://cafe.naver.com/palisadepeople/78", "엔진 소음", ""])
        d2 = dwb.create_sheet("기타 차종")
        d2.append(["No", "커뮤니티", "차종", "게시일", "URL", "주요 내용"])
        d2.append([1, "그랜저 동호회", "GN7", "11월 10일", "https://cafe.naver.com/grandeur/1", "시트 리콜"])
        d2.cell(2, 6).fill = _Fill(fill_type="solid", fgColor="FFFFFF00")
        dpath = tmp_path / "261110차종별 온라인 동향.xlsx"
        dwb.save(dpath)
        db64 = base64.b64encode(dpath.read_bytes()).decode()
        got = page.evaluate("""async (b64) => {
          const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
          const rows = await dailyRowsFromFiles([new File([bytes], '261110차종별 온라인 동향.xlsx')],
            { from: new Date(2026, 10, 9, 11, 30), to: new Date(2026, 10, 10, 11, 30) });
          return rows.map((r) => [r.url, r.car, r.title]); }""", db64)
        assert got == [["https://cafe.naver.com/palisadepeople/77", "LX3", "2열 시트 리콜 받았는데"]], got  # 그랜저(GN7)는 대상 차종 아님
        # 찾기 처음: 폴더에서 찾는 기간(11-09~11-10)의 일일동향 엑셀만 읽음 (다른 날짜·다른 파일은 무시, 같은 날짜는 최근 파일)
        b64 = base64.b64encode(daily.read_bytes()).decode()
        page.evaluate("document.querySelector('#log').innerHTML = ''")
        res = page.evaluate("""async (b64) => {
          const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
          const file = (name, t) => ({ kind: 'file', getFile: async () => new File([bytes], name, { lastModified: t }) });
          const sub = { kind: 'directory', async *entries() { yield ['261110차종별 온라인 동향 (1).xlsx', file('261110차종별 온라인 동향 (1).xlsx', 1)]; } };
          const dir = { name: '일일동향', async *entries() {
            yield ['261105차종별 온라인 동향.xlsx', file('261105차종별 온라인 동향.xlsx', 1)];
            // 맥: 한글 이름이 자모를 풀어 쓴 방식(NFD)으로 옴
            yield ['261110차종별 온라인 동향.xlsx'.normalize('NFD'), file('261110차종별 온라인 동향.xlsx'.normalize('NFD'), 2)];
            yield ['보고서', sub];
            yield ['학_261110_차종별 온라인 동향_통합.xlsx', file('학_261110_차종별 온라인 동향_통합.xlsx', 8)];
            yield ['261110_차종별 온라인 동향 raw data.xlsx', file('261110_차종별 온라인 동향 raw data.xlsx', 9)];
            yield ['메모.xlsx', file('메모.xlsx', 4)];
          } };
          const rows = await dailyRowsFromDir(dir, { from: new Date(2026, 10, 9, 11, 30), to: new Date(2026, 10, 10, 11, 30) });
          return { n: rows.length, log: document.querySelector('#log').innerText };
        }""", b64)
        # 노란색은 '261110차종별 온라인 동향.xlsx'(일일 부정 이슈 수집 엑셀)에서만 · 통합·raw data 파일은 읽지 않음
        assert res["n"] == 3 and "261110차종별 온라인 동향.xlsx:" in res["log"] and "(1).xlsx" not in res["log"] and "261105" not in res["log"] and "raw data.xlsx:" not in res["log"] and "통합" not in res["log"], res
        assert not errors, errors
        ctx.close()


def test_naver_login_gate(tmp_path: Path):
    """네이버 로그인이 풀려 있으면 카페 수집을 시작하지 않고 빨간 경고(사이렌)를 띄우고, 로그인되면 몇 초 안에 이어서 시작.
    '수집 취소'면 시작하지 않음. 유튜브만 수집할 때는 막지 않음."""
    with sync_playwright() as p:
        ctx = p.chromium.launch_persistent_context(
            str(tmp_path / "profile"), executable_path=CHROMIUM, headless=True, timezone_id="Asia/Seoul",
            args=[f"--disable-extensions-except={EXT_DIR}", f"--load-extension={EXT_DIR}"])
        sw = ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event("serviceworker")
        ext = f"chrome-extension://{sw.url.split('/')[2]}"
        page = ctx.new_page()
        page.on("dialog", lambda d: d.accept())
        page.goto(f"{ext}/lx3.html")
        page.evaluate("lx3Init")
        page.evaluate("window.__sirens = 0; sirenOnce = () => { window.__sirens++; }")
        # 실제 네이버에 접속하지 않게: 동호회만 · 카페 검색 화면은 빈 결과로 흉내
        page.evaluate("""() => { document.querySelector('#chNews').checked = false; document.querySelector('#chCommunity').checked = false;
          document.querySelector('#query').value = '시트'; scanSearchPage = async () => ({ items: [], noResult: true, login: false, title: '', hints: [] }); }""")
        assert "로그인이 필요" in page.inner_text("#login")
        # 로그인 안 됨 → 찾기를 눌러도 시작하지 않고 경고
        page.evaluate("() => { search(); }")
        page.locator("#loginAlarm").wait_for()
        assert "네이버 로그인이 풀려 있습니다" in page.inner_text("#loginAlarm")
        assert page.evaluate("running") is False and page.evaluate("window.__sirens") >= 1
        # 로그인하면 몇 초 안에 경고가 닫히고 찾기 시작
        ctx.add_cookies(NAVER_LOGIN)
        page.locator("#loginAlarm.ok").wait_for(timeout=10000)
        assert "로그인 확인" in page.inner_text("#loginAlarm")
        page.wait_for_function("() => running === true", timeout=10000)  # 찾기가 이어서 시작됨
        assert "네이버 로그인됨" in page.inner_text("#login")
        page.evaluate("stopRequested = true")
        page.wait_for_function("() => running === false", timeout=120000)
        # 다시 로그아웃 → '수집 취소'면 시작하지 않음
        ctx.clear_cookies()
        page.evaluate("() => { search(); }")
        page.locator("#loginAlarm").wait_for()
        page.click("#loginAlarm .la-mute")
        page.click("#loginAlarm .la-cancel")
        page.locator("#loginAlarm").wait_for(state="detached")
        assert page.evaluate("running") is False and "시작하지 않았습니다" in page.inner_text("#summary")
        # 댓글 수집: 카페 글이 있으면 같은 경고, 유튜브만이면 막지 않음
        page.goto(f"{ext}/app.html")
        page.evaluate("sirenOnce = () => {}")
        page.fill("#urls", "https://cafe.naver.com/aacafe/1")
        page.click("#start")
        page.locator("#loginAlarm").wait_for()
        page.click("#loginAlarm .la-cancel")
        page.locator("#summary", has_text="시작하지 않았습니다").wait_for()
        assert page.evaluate("typeof naverLoginGate") == "function"
        ctx.close()


def test_kakao_notify(tmp_path: Path):
    """카카오톡 알림: 머리말 '[💺 LX3 전동 시트 관련 💺]' 다음 줄부터 내용이 한 줄씩. 켜야만 보내고,
    직접 시작한 수집은 '직접 … 알림'을 켰을 때만. 설정 화면에 리다이렉트 URI · 연결 상태."""
    sent = []
    with sync_playwright() as p:
        ctx = p.chromium.launch_persistent_context(
            str(tmp_path / "profile"), executable_path=CHROMIUM, headless=True, timezone_id="Asia/Seoul",
            args=[f"--disable-extensions-except={EXT_DIR}", f"--load-extension={EXT_DIR}"])
        ctx.route("https://kapi.kakao.com/**", lambda route: (sent.append(route.request.post_data or ""), route.fulfill(
            status=200, content_type="application/json", body='{"result_code":0}')))
        sw = ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event("serviceworker")
        ext = f"chrome-extension://{sw.url.split('/')[2]}"
        page = ctx.new_page()
        page.goto(f"{ext}/lx3.html")
        page.evaluate("lx3Init")
        page.locator("#settings > summary").click()
        page.locator("#kakaoStatus", has_text="연결 안 됨").wait_for()
        assert "chromiumapp.org/kakao" in page.inner_text("#kakaoRedirect")
        # 연결된 상태로 (토큰 유효)
        page.evaluate("""chrome.storage.local.set({ kakaoRestKey: 'k', kakaoSecret: 's',
          kakaoAuth: { access: 'tok', accessExp: Date.now() + 3600000, refresh: 'r', refreshExp: Date.now() + 30 * 86400000, at: Date.now() } })""")
        page.evaluate("kakaoNotify(['🚀 자동 수집 시작', '11:30 시작'], { auto: true })")
        assert sent == []  # 알림을 켜지 않으면 보내지 않음
        page.evaluate("chrome.storage.local.set({ kakaoOn: true })")
        page.evaluate("kakaoNotify(['🚀 자동 수집 시작', '11:30 시작', '', '기간 11/13 11:30 ~ 11/16 11:30'], { auto: true })")
        page.evaluate("kakaoNotify(['직접 찾기'], { auto: false })")  # 직접 시작한 수집은 따로 켜야
        assert len(sent) == 1, sent
        from urllib.parse import parse_qs
        tpl = json.loads(parse_qs(sent[0])["template_object"][0])
        assert tpl["text"] == "[💺 LX3 전동 시트 관련 💺]\n\n🚀 자동 수집 시작\n11:30 시작\n기간 11/13 11:30 ~ 11/16 11:30", tpl
        page.evaluate("chrome.storage.local.set({ kakaoManual: true })")
        page.evaluate("kakaoNotify(['직접 찾기'], { auto: false })")
        assert len(sent) == 2
        # 테스트 알림 버튼
        page.reload()
        page.evaluate("lx3Init")
        page.locator("#settings > summary").click()
        page.locator("#kakaoStatus", has_text="✓ 연결됨").wait_for()
        page.click("#kakaoTest")
        page.locator("#kakaoInfo", has_text="테스트 알림을 보냈습니다").wait_for()
        tpl = json.loads(parse_qs(sent[-1])["template_object"][0])
        assert tpl["text"].startswith("[💺 LX3 전동 시트 관련 💺]\n\n📨 테스트 알림 ("), tpl
        ctx.close()


def test_youtube_empty_response_is_failure(tmp_path: Path):
    """유튜브가 댓글 없이 빈 응답을 주면 잠시 뒤 한 번 더 받고, 그래도 0건이면 '0건 정상'이 아니라 실패로
    (오늘 파일의 그 영상 기존 댓글은 그대로 두고 '다시 수집' 목록에 오름). 댓글이 정말 0개인 영상(댓글 0개)은 0건 정상."""
    calls = {"n": 0, "zero": False}

    def yt(route):
        if "/youtubei/" in route.request.url:
            calls["n"] += 1
            body = {"onResponseReceivedEndpoints": [{"reloadContinuationItemsCommand": {"continuationItems": [
                {"commentsHeaderRenderer": {"countText": {"runs": [{"text": "댓글 "}, {"text": "0"}, {"text": "개"}]}}}]}}]} if calls["zero"] else {}
            return route.fulfill(status=200, content_type="application/json", body=json.dumps(body))
        return route.fulfill(status=200, content_type="text/html", body=YT_HTML)

    with sync_playwright() as p:
        ctx = p.chromium.launch_persistent_context(
            str(tmp_path / "profile"), executable_path=CHROMIUM, headless=True, timezone_id="Asia/Seoul",
            args=[f"--disable-extensions-except={EXT_DIR}", f"--load-extension={EXT_DIR}"])
        ctx.route("https://www.youtube.com/**", yt)
        sw = ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event("serviceworker")
        ext = f"chrome-extension://{sw.url.split('/')[2]}"
        page = ctx.new_page()
        page.goto(f"{ext}/app.html")
        err = page.evaluate("""() => collectYoutube({ url: 'https://youtu.be/YK_4bdxc4qM' }, () => false).then(() => 'ok', (e) => e.message)""")
        assert "댓글을 하나도 읽지 못함" in err and "다시 수집" in err, err
        assert calls["n"] == 2, calls  # 한 번 더 받아 봄
        calls["zero"] = True
        res = page.evaluate("""async () => { const r = { url: 'https://youtu.be/YK_4bdxc4qM' }; await collectYoutube(r, () => false); return r.comments.length; }""")
        assert res == 0  # 댓글 0개 영상은 정상
        ctx.close()


def test_youtube_page_failure_retry(tmp_path: Path):
    """유튜브 댓글 한 쪽이 실패하면 잠시 뒤 다시 받고(성공하면 전부), 계속 실패하면 일부만 '정상'으로 두지 않고 실패로
    (기존 댓글 유지 · 다시 수집 목록) — 하루 사이 댓글 수가 크게 줄어 보이던 문제."""
    state = {"fail": 0}

    def yt(route):
        if "/youtubei/" in route.request.url:
            tok = json.loads(route.request.post_data or "{}").get("continuation")
            if tok == "TOP2" and state["fail"] > 0:
                state["fail"] -= 1
                return route.fulfill(status=500, body="")
            return route.fulfill(status=200, content_type="application/json", body=json.dumps(YT_PAGES.get(tok, {})))
        return route.fulfill(status=200, content_type="text/html", body=YT_HTML)

    with sync_playwright() as p:
        ctx = p.chromium.launch_persistent_context(
            str(tmp_path / "profile"), executable_path=CHROMIUM, headless=True, timezone_id="Asia/Seoul",
            args=[f"--disable-extensions-except={EXT_DIR}", f"--load-extension={EXT_DIR}"])
        ctx.route("https://www.youtube.com/**", yt)
        sw = ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event("serviceworker")
        ext = f"chrome-extension://{sw.url.split('/')[2]}"
        page = ctx.new_page()
        page.goto(f"{ext}/app.html")
        run = """() => { const r = { url: 'https://youtu.be/zzzzzzzzzzz' };
          return collectYoutube(r, () => false).then(() => 'ok ' + r.comments.length, (e) => e.message); }"""
        state["fail"] = 1  # 한 번 실패 → 다시 받아 전부
        assert page.evaluate(run) == "ok 4"
        state["fail"] = 99  # 계속 실패 → 일부만 읽고 끊김 = 실패
        err = page.evaluate(run)
        assert "일부만 읽고 끊김" in err and "다시 수집" in err, err
        ctx.close()


def test_youtube_newest_sort(tmp_path: Path):
    """유튜브 댓글은 '최신순'으로 받는다: 인기순 목록은 일부 댓글을 빼고 보여 주므로(화면 345 · 인기순 328 · 최신순 345)."""
    pages = {
        "TOP1": {"onResponseReceivedEndpoints": [{"reloadContinuationItemsCommand": {"continuationItems": [
            {"commentsHeaderRenderer": {"countText": {"runs": [{"text": "댓글 "}, {"text": "3"}, {"text": "개"}]},
             "sortMenu": {"sortFilterSubMenuRenderer": {"subMenuItems": [
                 {"title": "인기순", "serviceEndpoint": {"continuationCommand": {"token": "TOP1"}}},
                 {"title": "최신순", "serviceEndpoint": {"continuationCommand": {"token": "NEW1"}}}]}}}}]}}],
            "frameworkUpdates": {"entityBatchUpdate": {"mutations": [yt_payload("A", "앨리스", "인기 댓글")]}}},
        "NEW1": {"frameworkUpdates": {"entityBatchUpdate": {"mutations": [
            yt_payload("A", "앨리스", "인기 댓글"), yt_payload("B", "밥", "숨겨졌던 댓글"), yt_payload("C", "칼", "새 댓글")]}}},
    }
    seen = []

    def yt(route):
        if "/youtubei/" in route.request.url:
            tok = json.loads(route.request.post_data or "{}").get("continuation")
            seen.append(tok)
            return route.fulfill(status=200, content_type="application/json", body=json.dumps(pages.get(tok, {})))
        return route.fulfill(status=200, content_type="text/html", body=YT_HTML)

    with sync_playwright() as p:
        ctx = p.chromium.launch_persistent_context(
            str(tmp_path / "profile"), executable_path=CHROMIUM, headless=True, timezone_id="Asia/Seoul",
            args=[f"--disable-extensions-except={EXT_DIR}", f"--load-extension={EXT_DIR}"])
        ctx.route("https://www.youtube.com/**", yt)
        sw = ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event("serviceworker")
        ext = f"chrome-extension://{sw.url.split('/')[2]}"
        page = ctx.new_page()
        page.goto(f"{ext}/app.html")
        got = page.evaluate("""async () => { const r = { url: 'https://youtu.be/zzzzzzzzzzz' }; await collectYoutube(r, () => false);
          return r.comments.map((c) => c.content); }""")
        assert sorted(got) == ["새 댓글", "숨겨졌던 댓글", "인기 댓글"], got
        assert seen == ["TOP1", "NEW1"], seen
        ctx.close()


def test_youtube_shorts_redirect(tmp_path: Path):
    """유튜브가 영상을 쇼츠 화면(/shorts/)으로 넘겨도 따라가지 않고(크롬 CORS 오류 · 수집 실패 방지)
    일반 영상처럼 내부 API(next)로 제목·채널·게시일·댓글을 받는다 (2026-12-10 Gw8QlbmzHY8)."""
    hits = []
    next_first = {"contents": {"twoColumnWatchNextResults": {"results": {"results": {"contents": [
        {"videoPrimaryInfoRenderer": {"title": {"runs": [{"text": "현대차의 군대식 해결방법"}]}, "dateText": {"simpleText": "2026. 5. 7."}}},
        {"videoSecondaryInfoRenderer": {"owner": {"videoOwnerRenderer": {"title": {"runs": [{"text": "모트라인 MOTline"}]}}}}},
        {"itemSectionRenderer": {"sectionIdentifier": "comment-item-section", "contents": [
            {"continuationItemRenderer": {"continuationEndpoint": {"continuationCommand": {"token": "TOP1"}}}}]}}]}}}}}

    def yt(route):
        u = route.request.url
        hits.append(u)
        if "/watch" in u:
            return route.fulfill(status=303, headers={"Location": "https://www.youtube.com/shorts/Gw8QlbmzHY8"}, body="")
        if "/shorts/" in u:
            return route.fulfill(status=500, body="")
        body = json.loads(route.request.post_data or "{}")
        if body.get("videoId"):
            return route.fulfill(status=200, content_type="application/json", body=json.dumps(next_first))
        return route.fulfill(status=200, content_type="application/json", body=json.dumps(YT_PAGES.get(body.get("continuation"), {})))

    with sync_playwright() as p:
        ctx = p.chromium.launch_persistent_context(
            str(tmp_path / "profile"), executable_path=CHROMIUM, headless=True, timezone_id="Asia/Seoul",
            args=[f"--disable-extensions-except={EXT_DIR}", f"--load-extension={EXT_DIR}"])
        ctx.route("https://www.youtube.com/**", yt)
        sw = ctx.service_workers[0] if ctx.service_workers else ctx.wait_for_event("serviceworker")
        ext = f"chrome-extension://{sw.url.split('/')[2]}"
        page = ctx.new_page()
        errors = []
        page.on("console", lambda m: m.type == "error" and errors.append(m.text))
        page.goto(f"{ext}/app.html")
        got = page.evaluate("""async () => { const r = { url: 'https://www.youtube.com/watch?v=Gw8QlbmzHY8' };
          await collectYoutube(r, () => false); return { n: r.comments.length, title: r.title, author: r.author }; }""")
        assert got == {"n": 4, "title": "현대차의 군대식 해결방법", "author": "모트라인 MOTline"}, got
        assert not any("/shorts/" in h for h in hits), hits  # 쇼츠 화면으로 가지 않음
        assert not [e for e in errors if "CORS" in e], errors
        # 게시물 찾기 화면의 '유튜브 새 콘텐츠' 추가도 같은 방식
        page.goto(f"{ext}/lx3.html")
        info = page.evaluate("""async () => { const v = await readYoutubeInfo('https://youtu.be/Gw8QlbmzHY8');
          return { title: v.title, channel: v.channel, date: v.date && v.date.toISOString() }; }""")
        assert info == {"title": "현대차의 군대식 해결방법", "channel": "모트라인 MOTline", "date": "2026-05-06T15:00:00.000Z"}, info
        ctx.close()
