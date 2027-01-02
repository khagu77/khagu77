// 내 알림 · 정보: 카카오톡 연결 · 받을 채널 · 테스트 발송 · 비밀번호
import { esc, toast, busy, CH, CH_ORDER, chIcon, ROLE } from "../ui.js";
import { makeShortcut, isStandalone, guideHtml, bindGuide } from "../install.js";

export async function render(root, store) {
  const me = store.me;
  const chans = new Set(me.alertChannels?.length ? me.alertChannels : CH_ORDER);
  const kakaoId = store.settings.kakaoClientId;
  const favOnly = { cafe: true, youtube: true, ...(store.settings.alert?.favOnly || {}) };
  root.classList.add("set-view", "me-view"); // 설정 화면과 같은 작고 촘촘한 버튼·입력칸·스위치
  root.innerHTML = `
    <div class="page-head"><div><h1>내 알림 · 정보</h1><p>${esc(me.email)} · ${ROLE[me.role] || ""}</p></div></div>
    <div class="dash-grid stagger">
      <div class="card span-5 me-infocard" style="--i:0"><h3>👤 내 정보</h3><div class="me-info">
        <label class="field">이름<input class="input" id="name" value="${esc(me.name || "")}"></label>
        <label class="field">부서<input class="input" id="dept" value="${esc(me.dept || "")}"></label>
        <button class="btn me-save" id="saveMe">저장</button>
        <div class="me-mail">
          <label class="field">이메일 (로그인 아이디)<input class="input" id="newMail" type="email" autocomplete="email" value="${esc(me.email || "")}"></label>
          <label class="field">현재 비밀번호<input class="input" id="curPw" type="password" autocomplete="current-password" placeholder="이메일을 바꿀 때만"></label>
          <button class="btn ghost" id="chMail">✉️ 이메일 변경</button>
          <p class="hint">새 이메일로 확인 메일이 갑니다. 메일 속 링크를 누르면 바뀌고, 그다음부터 새 이메일로 로그인합니다.</p>
        </div>
        <button class="btn ghost" id="pw">🔑 비밀번호 재설정 메일 받기</button>
      </div>
        <div class="ins-row me-ins" id="insRow"><img src="/img/app-192.png?v=5" alt=""><span><b>바탕화면·홈 화면 바로가기</b><small>아이콘으로 브라우저 탭 없이 앱처럼 바로 열려요 · 기기마다 한 번씩</small></span><button class="btn ghost sm" id="howShort">❓ 만드는 법</button><button class="btn" id="mkShort">바로가기 만들기</button><div class="me-ins-pic" role="img" aria-label="노트북 바탕화면과 휴대폰 홈 화면에 바로가기 아이콘이 생긴 모습 (예시 그림)"></div></div>
      </div>
      <div class="card span-7 me-kkcard" style="--i:1"><h3>💬 카카오톡 알림</h3>
        <div style="display:flex;align-items:center;gap:16px;flex-wrap:wrap;margin-bottom:16px">
          <div style="width:64px;height:64px;border-radius:18px;background:#fee500;display:grid;place-items:center;font-size:32px;box-shadow:0 10px 30px rgba(254,229,0,.25);animation:float 3s ease-in-out infinite" title="카카오톡"><svg viewBox="0 0 64 64" width="50" height="50" aria-hidden="true"><path fill="#3c1e1e" d="M32 12C18.7 12 8 20.5 8 31c0 6.8 4.5 12.7 11.2 16.1l-2.3 8.4c-.2.7.6 1.3 1.2.9l9.9-6.6c1.3.2 2.6.2 4 .2 13.3 0 24-8.5 24-19S45.3 12 32 12z"/><text x="32" y="35.5" text-anchor="middle" font-family="Arial Black, Arial, sans-serif" font-weight="900" font-size="12.5" letter-spacing=".4" fill="#fee500">TALK</text></svg></div>
          <div style="flex:1;min-width:200px"><b>${me.kakaoConnected ? "카카오톡이 연결되어 있어요" : "카카오톡을 연결해 주세요"}</b>
            <div class="hint">주요 키워드가 걸린 새 게시물을 내 카카오톡 '나와의 채팅'으로 보내 드립니다. 언론 기사는 제목이 80% 이상 비슷하면 대표 1건만 보냅니다.</div></div>
          <div class="kk-act" style="display:flex;gap:8px">${me.kakaoConnected ? `<button class="btn" id="test">📨 테스트 발송</button><button class="btn ghost" id="unlink">🔌 연결 끊기</button>` : `<button class="btn primary" id="connect" ${kakaoId ? "" : "disabled"}>카카오톡 연결</button>`}</div>
        </div>
        ${kakaoId ? "" : `<p class="hint err">관리자가 아직 카카오 앱 키를 넣지 않았습니다 (설정 → API 키).</p>`}
        ${me.kakaoError ? `<p class="hint err">${esc(me.kakaoError)}</p>` : ""}
        <label class="toggle-row" style="margin-bottom:14px"><span class="switch"><input type="checkbox" id="alertOn" ${me.alertOn ? "checked" : ""}><span></span></span><b>알림 받기</b></label>
        <div class="field" style="margin-bottom:8px">받을 채널</div>
        <div class="chips" id="chs">${CH_ORDER.map((c) => `<button class="chip ${chans.has(c) ? "on" : ""}" data-v="${c}">${chIcon(c, true)} ${favOnly[c] ? `관심 ${CH[c].name}` : CH[c].name}</button>`).join("")}</div>
        <p class="hint" style="margin-top:8px">${favOnly.cafe || favOnly.youtube ? `동호회·유튜브는 <b>관심 동호회·관심 유튜브</b>에서 나온 글만 보냅니다 (네이버 전체·유튜브 전체 검색으로 찾은 글은 목록에서만 확인).` : ""}</p>
        <div class="card me-kkprev" style="margin-top:16px;background:var(--panel-2);box-shadow:none"><div class="hint" style="margin-bottom:8px">이런 모양으로 옵니다</div>
          <div class="kprev-row">
          <div class="kprev-wrap">
            <div class="kprev"><div class="kp-band" style="background-image:url(/img/kakao/news.jpg)"></div>
              <div class="kp-prof"><img src="/img/ch-news.png" alt="">언론 · 연합뉴스</div>
              <div class="kp-t">현대차 아이오닉5 ICCU 결함 무상수리 확대…12만대 대상</div>
              <div class="kp-d">[ 날짜 : 2026/11/29 13:19 ]</div>
              <div class="kp-btn">게시물 보기</div></div>
            <div class="kprev"><div class="kp-band" style="background-image:url(/img/kakao/fire.jpg)"></div>
              <div class="kp-prof"><img src="/img/ch-news.png" alt="">언론 · 채널A</div>
              <div class="kp-t">🔥 부산서 도로 달리던 승용차 엔진룸 화재</div>
              <div class="kp-d">[ 날짜 : 2026/11/29 10:02 ] · 차종미상</div>
              <div class="kp-btn">게시물 보기</div></div>
            <div class="kprev"><div class="kp-band kp-yt" style="background-image:url(https://i.ytimg.com/vi/IoAbvF2Q0rY/mqdefault.jpg),url(/img/kakao/youtube.jpg)"></div>
              <div class="kp-prof"><img src="/img/ch-youtube.png" alt="">유튜브 · 왜있슈TV</div>
              <div class="kp-t">성로야!! 우린 그차의 소비자가 아니야....</div>
              <div class="kp-d">[ 날짜 : 2026/11/29 02:33 ]</div>
              <div class="kp-btn">게시물 보기</div></div>
          </div>
          <div class="kp-legend"><b>맨 위 그림</b>
            <div><i>유튜브</i>영상 썸네일</div>
            <div><i>사고</i>사고 색 띠</div>
            <ul><li>🔥 화재</li><li>💥🚘 돌진</li><li>⛔🚗 역주행</li><li>🚙💨💨 급발진</li><li>🛑🚗 주행 중 시동꺼짐</li><li>⛑️ 산재·임직원 사건사고</li><li>✊ 노사 갈등</li></ul>
            <div><i>그 밖</i>채널 색 띠</div>
          </div>
          </div></div>
      </div>
      <div class="card span-12 me-push" style="--i:2"><h3>📱 폰 잠금화면 알림 (이 기기)</h3>
        <div class="push-top"><div class="push-main">
        <p class="hint" style="margin:0 0 12px">카톡 '나에게 보내기'는 휴대폰 알림이 오지 않아서, 같은 알림을 <b>이 기기</b>로도 보냅니다. 폰이 잠겨 있어도 잠금화면에 뜨고 기본 알림음이 울립니다.<br>알림을 누르면 게시물이 열립니다. (위 '알림 받기'·'받을 채널' 설정을 그대로 따름)</p>
        <div id="pushBox" class="push-box"></div></div>
          <div class="og-col cr-help cr-side">
            <div class="cr-txt"><div class="cr-head"><span class="cr-bell">📢</span><b>'알림이 차단되어 있어요'가 뜰 때</b> <small>윈도우·맥 크롬 같음</small></div>주소창 맨 왼쪽 <b>⚙ 아이콘</b>을 누르면 오른쪽 같은 창이 떠요. <b>알림</b>을 켜고 페이지를 <b>새로고침</b>한 뒤 '이 기기에서 알림 받기'를 다시 누르세요. 컴퓨터 설정에서 알림을 허용해도 이건 따로 켜야 해요.</div>
            <div class="cr-mock" role="img" aria-label="크롬 사이트 설정 창 예시: 알림 켜기">
              <div class="cr-bar"><i class="cr-ic">⚙</i><span>${location.hostname}/…</span></div>
              <div class="cr-pop">
                <div class="cr-h">${location.hostname}<span>✕</span></div>
                <div class="cr-r cr-sub">🔒 이 연결은 안전합니다<span>›</span></div>
                <div class="cr-r cr-hl">🔔 알림<i class="cr-tg on"></i></div>
                <div class="cr-r">🔊 소리<i class="cr-tg on"></i></div>
                <div class="cr-r cr-sub">⚙ 사이트 설정<span>↗</span></div>
              </div>
              <i class="cr-mk k1">1</i><i class="cr-mk k2">2</i>
            </div>
          </div>
        </div>
        <div class="og-title"><span>🛠</span>알림이 오지 않을 때 · 설정 방법 안내</div>
        <div class="os-guide">
          <div class="og-col og-win">
            <div class="og-h"><span class="og-ico"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="#00A4EF" d="M1 1h10.4v10.4H1zM12.6 1H23v10.4H12.6zM1 12.6h10.4V23H1zM12.6 12.6H23V23H12.6z"/></svg></span><div><b>Windows</b><small>크롬·엣지 · <em>오른쪽 아래</em>에 뜸</small></div></div>
            <ol>
              <li>이 컴퓨터에서 <b>이 기기에서 알림 받기</b> 켜기 <span>컴퓨터마다 따로</span></li>
              <li>'알림이 차단되어 있어요'가 뜨면: 주소창 왼쪽 <b>⚙(자물쇠) → 사이트 설정 → 알림: 허용</b> → 새로고침 <span>윈도우 설정과 별개</span></li>
              <li><b>설정 → 시스템 → 알림</b>에서 <b>Google Chrome</b>(엣지는 Microsoft Edge) 켜기</li>
              <li><b>방해 금지</b>(집중 지원)가 켜져 있으면 끄기</li>
              <li>아이콘이 예전 모양이면 <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>R</kbd> → 크롬을 완전히 껐다 켜기</li>
            </ol>
          </div>
          <div class="og-col og-mac">
            <div class="og-h"><span class="og-ico"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M12.152 6.896c-.948 0-2.415-1.078-3.96-1.04-2.04.027-3.91 1.183-4.961 3.014-2.117 3.675-.546 9.103 1.519 12.09 1.013 1.454 2.208 3.09 3.792 3.039 1.52-.065 2.09-.987 3.935-.987 1.831 0 2.35.987 3.96.948 1.637-.026 2.676-1.48 3.676-2.948 1.156-1.688 1.636-3.325 1.662-3.415-.039-.013-3.182-1.221-3.22-4.857-.026-3.04 2.48-4.494 2.597-4.559-1.429-2.09-3.623-2.324-4.39-2.376-2-.156-3.675 1.09-4.61 1.09zM15.53 3.83c.843-1.012 1.4-2.427 1.245-3.83-1.207.052-2.662.805-3.532 1.818-.78.896-1.454 2.338-1.273 3.714 1.338.104 2.715-.688 3.559-1.701"/></svg></span><div><b>macOS</b><small>크롬·사파리 · <em>오른쪽 위</em>에 뜸</small></div></div>
            <ol>
              <li>이 맥에서 <b>이 기기에서 알림 받기</b> 켜기 <span>컴퓨터마다 따로</span></li>
              <li>'알림이 차단되어 있어요'가 뜨면: 크롬 주소창 왼쪽 <b>⚙(자물쇠) → 사이트 설정 → 알림: 허용</b> → 새로고침 (사파리는 <b>설정 → 웹사이트 → 알림</b>에서 허용) <span>맥 설정과 별개</span></li>
              <li><b>시스템 설정 → 알림 → Google Chrome</b>(사파리는 Safari) → <b>알림 허용</b> 켜고 스타일 <b>배너</b> 또는 <b>알림</b></li>
              <li><b>제어 센터 → 집중 모드</b>가 켜져 있으면 끄기</li>
              <li>크롬 창은 닫아도 되지만 <kbd>⌘</kbd>+<kbd>Q</kbd>로 <b>완전히 끄면</b> 알림이 오지 않음</li>
              <li>왼쪽 아이콘은 항상 크롬 · 우리 아이콘은 알림 오른쪽 <b>›</b>를 눌러 펼치면 보임</li>
            </ol>
          </div>
        </div>
        <div class="og-title"><span>📱</span>휴대폰 알림 설정 · 화면 보고 따라하기</div>
        <div class="os-guide og-phones">
          <div class="og-col og-ios">
            <div class="og-h"><span class="og-ico"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="currentColor" d="M16.37 12.6c-.02-2.24 1.83-3.32 1.91-3.37-1.04-1.52-2.66-1.73-3.24-1.75-1.38-.14-2.69.81-3.39.81-.7 0-1.78-.79-2.92-.77-1.5.02-2.89.87-3.66 2.22-1.56 2.71-.4 6.72 1.12 8.92.75 1.07 1.63 2.28 2.79 2.24 1.12-.05 1.54-.72 2.89-.72s1.73.72 2.91.7c1.2-.02 1.96-1.09 2.7-2.17.85-1.24 1.2-2.45 1.22-2.51-.03-.01-2.34-.9-2.36-3.58zM14.15 6.03c.62-.75 1.03-1.78.92-2.82-.89.04-1.97.59-2.6 1.34-.57.66-1.07 1.71-.94 2.73.99.08 2.01-.5 2.62-1.25z"/></svg></span><div><b>iPhone · iPad</b><small>홈 화면 아이콘으로 연 앱만 · <em>잠금화면</em>에도 뜸</small></div></div>
            <div class="og-shot">
              <a class="og-img" href="/img/guide-ios-notif.jpg" target="_blank" rel="noopener" title="크게 보기"><img src="/img/guide-ios-notif.jpg" alt="아이폰 알림 설정 화면 예시" loading="lazy"><i class="mk m1">2</i><i class="mk m2">3</i><i class="mk m3">3</i><i class="mk m4">4</i><i class="mk m5">4</i></a>
              <ol>
                <li>홈 화면 <b>현대차 이슈 모니터링</b> 아이콘으로 열고 <b>이 기기에서 알림 받기</b> <span>사파리 탭 안에선 안 됨</span></li>
                <li>아이폰 <b>설정 → 알림 → 현대차 이슈 모니터링</b> → <b>알림 허용</b> 켜기</li>
                <li><b>잠금 화면 · 알림 센터 · 배너</b> 모두 체크 → <b>배너 스타일: 지속적 표시</b> (영상 보다가도 안 놓침)</li>
                <li><b>사운드</b> 켜기 · <b>미리보기 표시: 항상</b>(잠긴 화면에서도 제목 보임)</li>
                <li><b>설정 → 알림 → 시간 지정 요약</b>은 끔 · <b>집중 모드</b>(방해금지)도 끄기</li>
              </ol>
            </div>
          </div>
          <div class="og-col og-and">
            <div class="og-h"><span class="og-ico"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><g fill="#A4C639"><path d="M5.9 9.9a6.1 5.6 0 0 1 12.2 0z"/><path d="M8.3 3.1l1.2 2M15.7 3.1l-1.2 2" stroke="#A4C639" stroke-width=".8" stroke-linecap="round"/><path d="M5.9 10.6h12.2v7.6a1.4 1.4 0 0 1-1.4 1.4H7.3a1.4 1.4 0 0 1-1.4-1.4z"/><rect x="2.6" y="10.6" width="2.5" height="6.6" rx="1.25"/><rect x="18.9" y="10.6" width="2.5" height="6.6" rx="1.25"/><rect x="8.4" y="17" width="2.5" height="5.4" rx="1.25"/><rect x="13.1" y="17" width="2.5" height="5.4" rx="1.25"/></g><circle cx="9.5" cy="7.6" r=".7" fill="#fff"/><circle cx="14.5" cy="7.6" r=".7" fill="#fff"/></svg></span><div><b>Android</b><small>크롬 또는 설치한 앱 · <em>위에서 내려옴</em></small></div></div>
            <div class="og-shot">
              <div class="og-img and-mock" role="img" aria-label="삼성 갤럭시 알림 설정 화면 예시">
                <div class="am-top"><span>‹</span><b>알림</b></div>
                <div class="am-app"><img src="/img/app-192.png?v=5" alt=""><b>현대차 이슈 모니터링</b></div>
                <div class="am-row am-hl"><b>알림 받기</b><i class="tg on"></i></div>
                <div class="am-sec">알림 유형</div>
                <div class="am-card"><div class="am-row"><span>잠금화면</span><i class="tg on"></i></div><div class="am-row"><span>팝업</span><i class="tg on"></i></div><div class="am-row"><span>배지</span><i class="tg on"></i></div></div>
                <div class="am-sec">기타</div>
                <div class="am-card"><div class="am-row"><span>소리 및 진동</span><small>기본</small></div><div class="am-row"><span>알림 카테고리</span><small>›</small></div></div>
                <div class="am-cap">예시 화면 · 삼성 갤럭시</div>
                <i class="mk m1">2</i><i class="mk m2">3</i><i class="mk m3">3</i>
              </div>
              <ol>
              <li>크롬(또는 홈 화면 아이콘)에서 열고 <b>이 기기에서 알림 받기</b> → <b>허용</b></li>
              <li>폰 <b>설정 → 애플리케이션 → Chrome</b>(앱을 설치했으면 <b>현대차 이슈 모니터링</b>) → <b>알림</b> 켜기</li>
              <li>같은 화면의 알림 종류에서 <b>소리</b>와 <b>팝업으로 표시</b>(삼성: '소리 및 팝업') 켜기</li>
              <li>크롬 <b>⋮ → 설정 → 사이트 설정 → 알림</b>에서 <b>${location.hostname}</b>이 '허용'인지 확인</li>
              <li><b>배터리 → 백그라운드 사용 제한</b>에서 크롬을 <b>제한 없음</b>으로 (절전이 알림을 늦춤) · <b>방해 금지</b> 끄기</li>
              <li>제조사마다 메뉴 이름이 조금 달라요 · 설정 위 <b>검색창에 '알림'</b>을 넣으면 빨리 찾아요</li>
            </ol>
            </div>
          </div>
        </div>
        <p class="hint og-foot">설정 후 위 <b>🔔 시험 알림 보내기</b>로 확인해 보세요. 그래도 안 오면 이 화면을 캡처해 관리자에게 보내 주세요.</p>
      </div>
    </div>`;
  const $q = (s) => root.querySelector(s);
  const save = async (patch, msg = "저장했습니다") => { try { await store.be.updateMe(patch); Object.assign(me, patch); toast(msg); } catch (e) { toast(e.message, "err"); } };
  $q("#alertOn").onchange = (e) => save({ alertOn: e.target.checked }, e.target.checked ? "알림을 켰습니다" : "알림을 껐습니다");
  $q("#chs").onclick = (e) => {
    const b = e.target.closest(".chip");
    if (!b) return;
    chans.has(b.dataset.v) ? chans.delete(b.dataset.v) : chans.add(b.dataset.v);
    b.classList.toggle("on");
    save({ alertChannels: [...chans] }, "받을 채널을 바꿨습니다");
  };
  // 알림 설정 예시 화면: 누르면 같은 화면 위에 크게 띄움 (새 창 X)
  root.querySelectorAll(".og-img").forEach((el) => {
    el.style.cursor = "zoom-in";
    el.addEventListener("click", (e) => { e.preventDefault(); zoomShot(el); });
  });
  $q("#saveMe").onclick = () => save({ name: $q("#name").value.trim(), dept: $q("#dept").value.trim() });
  // 이메일 변경: 현재 비밀번호로 본인 확인 → 새 이메일로 확인 메일 (링크를 눌러야 바뀜)
  $q("#chMail").onclick = (e) => busy(e.currentTarget, async () => {
    const mail = $q("#newMail").value.trim(), pw = $q("#curPw").value;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) return toast("이메일 주소를 확인해 주세요", "err");
    if (mail.toLowerCase() === String(me.email || "").toLowerCase()) return toast("지금 이메일과 같습니다", "err");
    if (!pw) return toast("현재 비밀번호를 넣어 주세요", "err");
    const KO = { "auth/wrong-password": "비밀번호가 맞지 않습니다", "auth/invalid-credential": "비밀번호가 맞지 않습니다", "auth/email-already-in-use": "이미 쓰고 있는 이메일입니다", "auth/invalid-email": "이메일 주소를 확인해 주세요", "auth/too-many-requests": "시도가 너무 많습니다. 잠시 뒤 다시 해 주세요" };
    try { await store.be.changeEmail(mail, pw); $q("#curPw").value = ""; toast(`${mail} 로 확인 메일을 보냈습니다. 메일 속 링크를 누르면 바뀝니다`, "ok", 7000); }
    catch (err) { toast(KO[err.code] || err.message, "err", 5000); }
  });
  $q("#pw").onclick = () => store.be.resetPw(me.email).then(() => toast("비밀번호 재설정 메일을 보냈습니다")).catch((e) => toast(e.message, "err"));
  $q("#connect")?.addEventListener("click", () => {
    const redirect = `${location.origin}/kakao.html`;
    location.href = `https://kauth.kakao.com/oauth/authorize?${new URLSearchParams({ client_id: kakaoId, redirect_uri: redirect, response_type: "code", scope: "talk_message" })}`;
  });
  $q("#test")?.addEventListener("click", (e) => busy(e.currentTarget, async () => { try { const r = await store.be.kakaoTest(); toast(r?.fallback ? `카드 모양이 안 돼 글자로 보냈습니다: ${r.fallback}` : `카카오톡을 확인해 보세요 📨${r?.cards ? ` (알림 카드 예시 ${r.cards}건 포함)` : ""}`, r?.fallback ? "err" : undefined, 6000); } catch (err) { toast(err.message, "err", 6000); } }));
  drawPush(root.querySelector("#pushBox"), store);
  if (isStandalone()) {
    // 앱(바로가기)으로 열었을 때: 칸은 그대로 두고 '이미 앱으로 열려 있어요' 표시 · 다른 기기용 '만드는 법'은 남김
    const row = $q("#insRow");
    row?.classList.add("is-app");
    const sm = row?.querySelector("small");
    if (sm) sm.textContent = "이 기기에는 바로가기가 있어요 · 다른 기기는 '만드는 법'을 보고 한 번씩";
    $q("#mkShort")?.replaceWith(Object.assign(document.createElement("span"), { className: "ig-open me-open", innerHTML: "<i>✅</i><b>이미 앱으로 열려 있어요</b>" }));
  }
  {
    $q("#mkShort")?.addEventListener("click", () => makeShortcut());
    $q("#howShort")?.addEventListener("click", async () => { const { modal } = await import("../ui.js"); const box = modal("📲 바로가기 만드는 법", guideHtml(), { ok: "닫기", cancel: "", wide: true }); requestAnimationFrame(() => bindGuide(document.querySelector(".modal-back:last-child") || document)); await box; });
  }
  $q("#unlink")?.addEventListener("click", async () => { await store.be.kakaoUnlink(); me.kakaoConnected = false; toast("연결을 끊었습니다"); render(root, store); });
}


// ── 이 기기에서 알림 받기 (웹 푸시) ──
const b64ToBytes = (b64) => { const p = "=".repeat((4 - (b64.length % 4)) % 4); const raw = atob((b64 + p).replace(/-/g, "+").replace(/_/g, "/")); return Uint8Array.from([...raw].map((c) => c.charCodeAt(0))); };
async function drawPush(box, store) {
  if (!box) return;
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const phone = ios || /Android/i.test(navigator.userAgent);
  const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  const supported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  if (!supported) {
    box.innerHTML = ios && !standalone
      ? `<div class="push-guide"><b>아이폰은 한 번만 이렇게 해 주세요</b><ol><li>${/CriOS/i.test(navigator.userAgent) ? "크롬 주소창 오른쪽" : "사파리 아래쪽(또는 크롬 주소창 오른쪽)"} <b>공유 버튼(□↑)</b> → <b>홈 화면에 추가</b></li><li>홈 화면에 생긴 <b>'현대차 이슈 모니터링'</b> 아이콘으로 다시 열고 로그인 (브라우저 탭 안에서는 아이폰이 알림을 막음)</li><li>이 화면(내 알림 · 정보)에서 <b>이 기기에서 알림 받기</b> 누르기</li></ol><p class="hint">iOS 16.4 이상에서 됩니다.</p></div>`
      : `<p class="hint err">이 브라우저는 폰 알림(웹 푸시)을 지원하지 않습니다. 크롬·엣지·사파리(아이폰은 홈 화면에 추가 후)에서 열어 주세요.</p>`;
    return;
  }
  const reg = await navigator.serviceWorker.register("/sw.js").catch(() => null);
  const sub = await reg?.pushManager.getSubscription().catch(() => null);
  const perm = Notification.permission;
  if (/\.web\.app$|\.firebaseapp\.com$/.test(location.hostname)) {
    box.innerHTML = `<div class="push-state"><span class="dot"></span>폰·컴퓨터 알림은 정식 주소에서 받아요</div><p class="hint">이 주소(${location.hostname})에서는 알림을 받지 않아요 (같은 알림이 두 번 오지 않게). <a href="https://im.linesquare.kr/#/me">im.linesquare.kr</a> 에서 켜 주세요.</p>`;
    return;
  }
  box.innerHTML = `
    <div class="push-state ${sub ? "on" : ""}"><span class="dot"></span>${sub ? "이 기기에서 알림을 받고 있어요" : perm === "denied" ? `이 기기는 알림이 <span class="blk-word">차단</span>되어 있어요` : "이 기기는 아직 알림을 받지 않아요"}</div>
    <div class="push-btns">${sub ? `<button class="btn" id="pTest">🔔 시험 알림 보내기</button><button class="btn" id="pTestSpike">🚨 이슈 급증 알림 시험</button><button class="btn ghost" id="pOff">🔕 이 기기 알림 끄기</button>` : `<button class="btn primary" id="pOn" ${perm === "denied" ? "disabled" : ""}>📱 이 기기에서 알림 받기</button>`}</div>
    ${perm === "denied" ? `<p class="hint err">브라우저가 <b>${location.hostname}</b> 알림을 '차단'으로 저장해 둔 상태예요. 컴퓨터·폰 설정에서 알림을 허용해도 이건 따로 풀어야 해요.<br>${/Safari/.test(navigator.userAgent) && !/Chrome|CriOS|Edg/.test(navigator.userAgent) && !ios ? "사파리 → <b>설정 → 웹사이트 → 알림</b> → 이 사이트를 <b>허용</b>" : ios ? "아이폰 <b>설정 → 알림 → 현대차 이슈 모니터링 → 알림 허용</b>" : /Android/.test(navigator.userAgent) ? "크롬 <b>⋮ → 설정 → 사이트 설정 → 알림</b> → 이 사이트를 <b>허용</b>" : "주소창 왼쪽 <b>⚙(자물쇠) 아이콘 → 사이트 설정 → 알림: 허용</b>"} → <b>새로고침</b> 뒤 다시 눌러 주세요.${phone ? "" : ` <a href="#" class="blk-go" id="blkGo">그림으로 보기 ↓</a>`}</p>` : ""}
    <p class="hint">휴대폰·컴퓨터마다 따로 켜야 합니다. ${ios ? "아이폰 무음 모드에서는 소리 없이 화면에만 뜹니다." : "폰이 무음·방해금지 모드면 소리 없이 뜹니다."}</p>`;
  // 컴퓨터에서 차단 상태면 아래 '차단 풀기' 안내 칸을 번쩍여 그쪽으로 유도
  const help = box.closest(".card")?.querySelector(".cr-help");
  help?.classList.toggle("blk-on", perm === "denied" && !phone);
  box.querySelector("#blkGo")?.addEventListener("click", (e) => { e.preventDefault(); help?.scrollIntoView({ behavior: "smooth", block: "center" }); });
  box.querySelector("#pOn")?.addEventListener("click", (e) => busy(e.currentTarget, async () => {
    try {
      const p = await Notification.requestPermission();
      if (p !== "granted") { toast("알림이 허용되지 않았습니다", "err"); return drawPush(box, store); }
      const { publicKey } = await store.be.pushKey();
      const s = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(publicKey) });
      await store.be.pushSubscribe(s.toJSON(), navigator.userAgent);
      toast("이 기기에서 알림을 받습니다 📱");
      await store.be.pushTest().catch(() => {});
    } catch (err) { toast(`알림 등록 실패: ${err.message}`, "err", 6000); }
    drawPush(box, store);
  }));
  box.querySelector("#pTest")?.addEventListener("click", (e) => busy(e.currentTarget, async () => {
    try { const r = await store.be.pushTest(); toast(r?.sent ? `시험 알림을 보냈습니다 (기기 ${r.devices}대)` : "보낼 기기가 없습니다. 다시 켜 주세요", r?.sent ? undefined : "err"); } catch (err) { toast(err.message, "err"); }
  }));
  box.querySelector("#pTestSpike")?.addEventListener("click", (e) => busy(e.currentTarget, async () => {
    try { const r = await store.be.pushTest("spike"); toast(r?.sent ? "이슈 급증 시험 알림을 보냈습니다 🚨" : "보낼 기기가 없습니다", r?.sent ? undefined : "err"); } catch (err) { toast(err.message, "err"); }
  }));
  box.querySelector("#pOff")?.addEventListener("click", (e) => busy(e.currentTarget, async () => {
    try { await store.be.pushUnsubscribe(sub.endpoint); await sub.unsubscribe(); toast("이 기기 알림을 껐습니다"); } catch (err) { toast(err.message, "err"); }
    drawPush(box, store);
  }));
}

// 예시 화면 확대 레이어 — 원본을 복제해 화면에 맞게 키움 · 바깥·✕·Esc로 닫기
function zoomShot(el) {
  const r = el.getBoundingClientRect();
  const k = Math.min((innerWidth * 0.9) / r.width, (innerHeight * 0.84) / r.height, 3.2);
  const back = document.createElement("div");
  back.className = "og-lb";
  back.innerHTML = `<button class="og-lb-x" type="button" aria-label="닫기">✕</button><div class="og-lb-box" style="width:${r.width * k}px;height:${r.height * k}px"></div><div class="og-lb-hint">바깥을 누르면 닫혀요</div>`;
  const c = el.cloneNode(true);
  c.removeAttribute("href");
  c.style.cssText = `width:${r.width}px;height:${r.height}px;transform:scale(${k});transform-origin:0 0;cursor:default;margin:0;--mk:${(1.7 / k).toFixed(3)}`;
  back.querySelector(".og-lb-box").append(c);
  document.body.append(back);
  requestAnimationFrame(() => back.classList.add("on"));
  const close = () => { back.classList.remove("on"); document.removeEventListener("keydown", esc); setTimeout(() => back.remove(), 250); };
  const esc = (e) => { if (e.key === "Escape") close(); };
  document.addEventListener("keydown", esc);
  back.addEventListener("click", (e) => { if (!e.target.closest(".og-lb-box") || e.target.closest(".og-lb-x")) close(); });
  back.querySelector(".og-lb-x").onclick = close;
}
