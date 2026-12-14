# AI 사용량 아이폰 위젯 (ChatGPT · Claude · Gemini)

![시안](preview/widget-preview.png)

- 홈화면 **중간 크기 위젯 하나에 셋이 한 줄로** 나옵니다.
- 맨 위 제목 **Ryan's AI Usage** 와 마지막 갱신 시각 (제목은 `scriptable/ai-usage.js` 맨 위 `TITLE` 에서 바꿈)
- **시계 모양 링**: 좌상단 작은 로고, 바깥 링 = 주간 한도, 안쪽 링 = 5시간 한도, 가운데 `41%` = 둘 중 **더 많이 쓴 쪽 %** (서비스 색).
- **잔량 10% 이하(사용 90% 이상)**: 링·숫자가 빨간색, 링 둘레로 붉게 번지는 빛과 물결, 링 끝에 반짝임 (iOS 위젯은 움직이는 효과를 못 써서 정지된 번짐으로 표현).
- 아래 줄 앞 작은 이중 원으로 구분: 바깥이 칠해진 것 = 주간(바깥 굵은 링), 안쪽이 칠해진 것 = 5시간(안쪽 가는 링)
- 아래 글씨는 짧게 줄을 나눠 겹치지 않게: `Weekly 41% · 3d` / `5h 18% · 3h` / `Extra 120 left`(오류면 `⚠︎ Login needed`).
- **배경**: 서비스 색 빛번짐 + 신경망 점·선 + 잔잔한 격자를 위젯이 직접 그림. (iCloud Drive 를 쓰는 경우에만 `Scriptable/ai-usage/background.jpg` 사진으로 바꿀 수 있음)
- **30분마다 자동 확인**: 맥 수집기가 30분마다 사용량을 모으고, 위젯도 30분마다 다시 읽습니다.

## 구조

```
맥 (30분마다, launchd)                      GitHub 비밀 Gist                아이폰
collector/ai_usage.py ──► usage.json 올림 ──► gist.githubusercontent.com ──► Scriptable 위젯 'AI 사용량'
```

아이폰은 CLI를 돌릴 수 없어서, 로그인된 맥이 대신 확인해 **비밀 Gist**(목록에 안 뜨는 비공개 링크)로 넘깁니다.
iCloud Drive 는 필요 없습니다. Gist 에는 사용 % · 초기화 시각 · 추가 한도 · 짧은 오류 문구만 올라가고,
자세한 오류 설명은 맥에만 남깁니다. 주소를 아는 사람은 이 숫자를 볼 수 있습니다.
인터넷이 안 될 때 위젯은 마지막으로 받은 값을 보여 줍니다.
(맥에 iCloud Scriptable 폴더가 있으면 거기에도 같이 씁니다.)

| 서비스 | 확인 방법 | 표시 |
|---|---|---|
| Claude | Claude Code 로그인 토큰으로 `api.anthropic.com/api/oauth/usage` (Settings > Usage 와 같은 값) | 5시간 한도 % · 주간 한도 % · 추가 사용 한도가 켜져 있으면 남은 $ |
| ChatGPT | Codex CLI ChatGPT 로그인(`~/.codex/auth.json`)으로 `chatgpt.com/backend-api/wham/usage` | 5시간 % · 주간 % · 남은 추가 크레딧 |
| Gemini | Antigravity CLI `agy usage` 의 **남은 %** → 사용 % = 100 − 남은 % | 5시간(모델 여러 개면 가장 많이 쓴 것) · 주간 |

## 1. 맥에 수집기 설치

필요한 것: `claude`, `codex`(ChatGPT 계정으로 `codex login`), `agy`, GitHub 계정.

```bash
cd ai-usage-widget/collector
bash install.sh
```

설치 스크립트가 하는 일:
1. **Claude 기존 토큰 백업** → `~/.ai-usage-widget/backup/`
   (키체인 `Claude Code-credentials`, `~/.claude/.credentials.json`, 환경변수 `CLAUDE_CODE_OAUTH_TOKEN`(setup-token), 셸 설정 파일의 해당 줄)
2. 지금 로그인에 사용량 조회 권한(`user:profile`)이 없으면 **`claude auth login`** 실행 → 브라우저에서 로그인.
   setup-token 은 `user:inference` 권한만 있어 사용량을 못 읽습니다. 무조건 다시 하려면 `bash install.sh --relogin`.
3. **GitHub 토큰 받기**: 토큰 만들기 화면이 열리면 `gist` 만 체크된 상태로 Generate token → 복사 →
   터미널의 `password data` 에 붙여 넣기(화면에 안 보이는 게 정상). 토큰은 맥 키체인 `ai-usage-widget-github` 에만 저장됩니다.
4. **비밀 Gist 만들기** + Gist 주소를 넣은 위젯 스크립트를 `~/.ai-usage-widget/ai-usage.js` 로 만들고, 맥 클립보드에 복사
5. 수집기를 `~/.ai-usage-widget/` 에 넣고 **매시 0분·30분** 실행 (launchd `local.ai-usage-widget`, 맥이 자는 동안 지난 시각은 깨어나자마자 한 번), 한 번 바로 실행

확인·문제 해결:
- 로그: `~/.ai-usage-widget/collector.log` · 손으로 실행: `python3 ~/.ai-usage-widget/ai_usage.py --print`
- Gist 주소: `~/.ai-usage-widget/config.json` (`gist_page` 를 브라우저로 열면 올라간 내용 확인)
- `agy usage` 마지막 출력: `~/.ai-usage-widget/agy-usage-last.txt` (형식이 달라 % 를 못 읽으면 이 파일을 보고 고칩니다)
- 토큰이 만료되면 수집기가 Claude Code·Codex 와 같은 방식으로 갱신해 원래 자리에 다시 저장합니다.
- GitHub 토큰을 바꾸려면: `security delete-generic-password -s ai-usage-widget-github` 후 `bash install.sh`
- 끄기: `bash uninstall.sh` (백업은 남김)

## 2. 아이폰에 위젯 스크립트 넣기

1. App Store 에서 **Scriptable** 설치
2. Scriptable → 오른쪽 위 **+** → 빈 화면을 눌러 **붙여넣기** → 위쪽 제목을 **AI 사용량** 으로 → **Done**
   - 설치 스크립트가 맥 클립보드에 위젯 스크립트를 복사해 둡니다. 맥과 아이폰이 같은 Apple ID 이고 Handoff 가 켜져 있으면 아이폰에서 바로 붙여넣기 됩니다.
   - 안 되면 설치 끝에 나온 `widget.js` 주소(또는 `config.json` 의 `widget_url`)를 아이폰 Safari 로 열어 전체 선택 → 복사
   - 저장소의 `scriptable/ai-usage.js` 는 Gist 주소가 비어 있는 원본입니다. 꼭 **설치 스크립트가 만든 것**을 쓰세요.
3. 스크립트를 눌러 실행 → 위젯 미리보기가 뜨면 성공

## 2-1. (선택) 맥이 꺼져 있어도 Claude · ChatGPT 갱신 — 아이폰이 직접 확인

```bash
cd ai-usage-widget/collector
bash phone-setup.sh
```

1. 브라우저가 두 번 열립니다: Claude 로그인 → ChatGPT 로그인. **위젯 전용 로그인**이라 맥의 Claude Code · Codex 로그인은 그대로입니다.
   (같은 로그인을 아이폰과 맥이 같이 쓰면 토큰을 갱신할 때 서로 로그인을 풀어 버리기 때문)
2. 로그인 정보는 화면에 보이지 않게 **맥 클립보드**로만 복사되고, 맥에서는 지워집니다.
3. 1~2분 안에 아이폰 Scriptable 에서 위젯 스크립트를 열어 **▶ 실행** → 클립보드의 코드를 읽어 Scriptable 키체인에 저장하고 클립보드를 비웁니다 (`저장 완료`).
   (Universal Clipboard 가 안 되면 코드를 붙여 넣는 칸이 뜹니다)

그 뒤로 위젯은 Claude · ChatGPT 를 아이폰에서 직접 확인하고(토큰 갱신도 아이폰이 함), 실패하면 맥이 올린 값을 보여 줍니다.
Gemini 는 계속 맥이 올린 값이고, 맥이 꺼져 75분이 넘으면 `Mac offline · Gemini last update Nh ago` 가 뜹니다.
아이폰 쪽 로그인이 풀리면(`⚠︎ Re-login`) `bash phone-setup.sh` 를 다시 하면 됩니다.

## 3. 홈화면에 위젯 추가 · 고르기

1. 홈화면 빈 곳을 **길게 누름** → 아이콘이 흔들리면 왼쪽 위 **편집 → 위젯 추가**
2. 목록에서 **Scriptable** 선택 → 옆으로 넘겨 **가로로 긴 중간 크기** 고르기 → **위젯 추가**
3. 추가된 위젯을 (흔들리는 상태에서) 누르거나, 평소에 **길게 눌러 → 위젯 편집**
4. **Script** 항목에서 **AI 사용량** 선택
5. **When Interacting** 은 `Run Script` 로 두면 위젯을 누를 때 바로 새로 읽음
6. **Parameter** 는 비워 두면 됨 (다른 주소의 usage.json 을 읽게 할 때만 `https://…` 입력)
7. 바깥을 눌러 닫고 **완료**

## 시안 다시 만들기

```bash
node preview/render.js   # Playwright 필요 → preview/widget-preview.png
```

`preview/shim.js` 가 Scriptable API 를 브라우저에서 흉내 내어 실제 위젯 코드를 그대로 그립니다.
테스트: `python3 -m pytest -q tests`
