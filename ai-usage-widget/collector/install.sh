#!/bin/bash
# AI 사용량 위젯 — 맥 수집기 설치
#  1) Claude 기존 토큰 백업  2) 필요하면 `claude auth login` (사용량 조회 권한 있는 로그인)
#  3) 수집기를 30분마다 실행(launchd)  4) 한 번 바로 실행
# 사용: bash install.sh            (권한 없는 토큰일 때만 다시 로그인)
#       bash install.sh --relogin  (무조건 다시 로그인)
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
APP="$HOME/.ai-usage-widget"
BACKUP="$APP/backup"
LABEL="local.ai-usage-widget"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
SERVICE="Claude Code-credentials"
TS="$(date +%Y%m%d-%H%M%S)"
RELOGIN=0; [[ "${1:-}" == "--relogin" ]] && RELOGIN=1

say() { printf '\n\033[1m▶ %s\033[0m\n' "$*"; }
warn() { printf '\033[33m  ⚠ %s\033[0m\n' "$*"; }
ok() { printf '\033[32m  ✓ %s\033[0m\n' "$*"; }

# 명령 위치 찾기: 이 스크립트(bash)는 zsh 의 PATH·alias 를 모르므로 zsh 설정으로도 찾아봄
find_bin() {
  local name="$1" p c
  p="$(command -v "$name" 2>/dev/null || true)"; [[ -n "$p" && -x "$p" ]] && { echo "$p"; return; }
  p="$(zsh -ilc "whence -p $name" </dev/null 2>/dev/null | tail -1)"; [[ -n "$p" && -x "$p" ]] && { echo "$p"; return; }
  p="$(zsh -ilc "alias $name" </dev/null 2>/dev/null | tail -1 | sed -E "s/^[^=]*=//; s/^'//; s/'\$//" | awk '{print $1}')"
  p="${p/#\~/$HOME}"; [[ -n "$p" && -x "$p" ]] && { echo "$p"; return; }
  for c in "$HOME/.local/bin/$name" "$HOME/.claude/local/$name" "/opt/homebrew/bin/$name" "/usr/local/bin/$name" \
           "$HOME/.npm-global/bin/$name" "$HOME/.bun/bin/$name" "$HOME/.antigravity/bin/$name" \
           "$HOME/Library/Application Support/Antigravity/bin/$name" \
           /Applications/Antigravity*.app/Contents/Resources/app/bin/"$name"; do
    [[ -x "$c" ]] && { echo "$c"; return; }
  done
  p="$(find "$HOME/.local" "$HOME/.claude" "$HOME/.antigravity" "$HOME/.gemini" "$HOME/.nvm" /Applications \
        -maxdepth 7 \( -type f -o -type l \) -name "$name" -perm -u+x 2>/dev/null | head -1)"
  [[ -n "$p" ]] && echo "$p"
  return 0
}

[[ "$(uname)" == "Darwin" ]] || { echo "맥에서 실행하세요."; exit 1; }
PY="$(command -v python3 || true)"
[[ -n "$PY" ]] || { echo "python3 가 없습니다. 'xcode-select --install' 후 다시 실행하세요."; exit 1; }
mkdir -p "$BACKUP"; chmod 700 "$APP" "$BACKUP"

# ---------------------------------------------------------------- 1. Claude 토큰 백업
say "Claude 기존 토큰 백업 → $BACKUP"
if security find-generic-password -a "$USER" -w -s "$SERVICE" > "$BACKUP/claude-keychain-$TS.json" 2>/dev/null; then
  chmod 600 "$BACKUP/claude-keychain-$TS.json"; ok "키체인 '$SERVICE' → claude-keychain-$TS.json"
else
  rm -f "$BACKUP/claude-keychain-$TS.json"; warn "키체인에 Claude 로그인 정보 없음"
fi
if [[ -f "$HOME/.claude/.credentials.json" ]]; then
  install -m 600 "$HOME/.claude/.credentials.json" "$BACKUP/claude-credentials-$TS.json"; ok "~/.claude/.credentials.json 백업"
fi
if [[ -n "${CLAUDE_CODE_OAUTH_TOKEN:-}" ]]; then
  ( umask 077; printf '%s\n' "$CLAUDE_CODE_OAUTH_TOKEN" > "$BACKUP/claude-setup-token-$TS.txt" ); ok "환경변수 CLAUDE_CODE_OAUTH_TOKEN(setup-token) 백업"
fi
for rc in .zshrc .zprofile .zshenv .bash_profile .bashrc .profile; do
  if [[ -f "$HOME/$rc" ]] && grep -q CLAUDE_CODE_OAUTH_TOKEN "$HOME/$rc"; then
    ( umask 077; { echo "# from ~/$rc"; grep -n CLAUDE_CODE_OAUTH_TOKEN "$HOME/$rc"; } >> "$BACKUP/claude-setup-token-lines-$TS.txt" )
    warn "~/$rc 에 CLAUDE_CODE_OAUTH_TOKEN 이 있음 (백업함). 이 줄이 있으면 Claude Code 는 setup-token 을 계속 씁니다 — 위젯과는 상관없음"
  fi
done

# ---------------------------------------------------------------- 2. 권한 있는 로그인
has_profile_scope() {
  security find-generic-password -a "$USER" -w -s "$SERVICE" 2>/dev/null \
    | "$PY" -c 'import json,sys; d=json.load(sys.stdin).get("claudeAiOauth",{}); sys.exit(0 if "user:profile" in d.get("scopes",[]) else 1)' 2>/dev/null
}
CLAUDE_BIN="$(find_bin claude)"
if [[ -z "$CLAUDE_BIN" ]]; then
  warn "claude 명령이 없습니다 — Claude 칸은 '로그인 필요'로 표시됩니다"
elif [[ $RELOGIN == 1 ]] || ! has_profile_scope; then
  say "Claude 다시 로그인 (setup-token 은 사용량 조회 권한이 없음) — 브라우저가 열리면 로그인하세요"
  env -u CLAUDE_CODE_OAUTH_TOKEN "$CLAUDE_BIN" auth login
  if has_profile_scope; then ok "user:profile 권한 확인 — 사용량 조회 가능"; else warn "아직 user:profile 권한이 없습니다. 'claude auth login' 을 다시 해 보세요"; fi
else
  ok "이미 사용량 조회 권한(user:profile)이 있는 로그인입니다"
fi

# ---------------------------------------------------------------- 3. 다른 CLI 확인
[[ -n "$CLAUDE_BIN" ]] && ok "claude: $CLAUDE_BIN"
AGY_BIN="$(find_bin agy)"
NODE_BIN="$(find_bin node)"
[[ -n "$AGY_BIN" ]] && ok "Antigravity CLI(agy): $AGY_BIN" || warn "agy 를 못 찾음 — Gemini 칸이 'agy missing' 으로 표시됩니다. 터미널에서 'type agy' 결과를 알려 주세요"
[[ -f "${CODEX_HOME:-$HOME/.codex}/auth.json" ]] && ok "Codex 로그인 있음(ChatGPT)" || warn "Codex 로그인 없음 — 'codex login' 으로 ChatGPT 계정 로그인하세요"

# ---------------------------------------------------------------- 4. 30분마다 실행
say "수집기 설치 · 30분마다 실행"
install -m 755 "$HERE/ai_usage.py" "$APP/ai_usage.py"

# ---------------------------------------------------------------- GitHub 비밀 Gist (iCloud Drive 대신)
say "아이폰으로 넘길 비밀 Gist 준비"
GH_SERVICE="ai-usage-widget-github"
if ! security find-generic-password -a "$USER" -s "$GH_SERVICE" >/dev/null 2>&1; then
  echo "  GitHub 토큰이 필요합니다 (gist 권한 하나만). 브라우저에서 토큰 만들기 화면을 엽니다."
  echo "  → Expiration 은 'No expiration' 또는 원하는 기간, 'gist' 만 체크된 상태로 Generate token → 토큰 복사"
  open "https://github.com/settings/tokens/new?scopes=gist&description=ai-usage-widget" 2>/dev/null || true
  echo "  아래 'password data' 에 토큰을 붙여 넣고 Enter (화면에 안 보이는 게 정상, 두 번 물어보면 두 번)"
  security add-generic-password -U -a "$USER" -s "$GH_SERVICE" -w
fi
"$PY" "$APP/ai_usage.py" --setup-gist "$HERE/../scriptable/ai-usage.js" > "$APP/gist-setup.txt"
WIDGET_URL="$("$PY" -c 'import json,sys; print(json.load(open(sys.argv[1]))["widget_url"])' "$APP/config.json")"
ok "비밀 Gist 준비 완료 (주소는 $APP/config.json)"
mkdir -p "$HOME/Library/LaunchAgents"
# 30분 자동 실행에는 zsh 설정이 없으므로 agy 위치와 (agy 가 node 로 돌 때 필요한) node 위치를 넣어 둠
EXTRA_PATH="$(dirname "${AGY_BIN:-/usr/bin/true}"):$(dirname "${NODE_BIN:-/usr/bin/true}"):$(dirname "${CLAUDE_BIN:-/usr/bin/true}")"
cat > "$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key><array><string>$PY</string><string>$APP/ai_usage.py</string></array>
  <!-- 매시 0분·30분. 시계 기준이라 맥이 자는 동안 지난 시각은 깨어나자마자 한 번 실행됨
       (StartInterval 은 깨어 있는 시간만 세서 깬 뒤 최대 30분 늦게 돌던 문제) -->
  <key>StartCalendarInterval</key><array>
    <dict><key>Minute</key><integer>0</integer></dict>
    <dict><key>Minute</key><integer>30</integer></dict>
  </array>
  <key>RunAtLoad</key><true/>
  <key>EnvironmentVariables</key><dict>
    <key>PATH</key><string>$EXTRA_PATH:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:$HOME/.local/bin</string>
    <key>AGY_BIN</key><string>${AGY_BIN}</string>
  </dict>
  <key>StandardOutPath</key><string>$APP/collector.log</string>
  <key>StandardErrorPath</key><string>$APP/collector.log</string>
</dict></plist>
EOF
launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true

say "지금 한 번 확인"
AGY_BIN="$AGY_BIN" PATH="$EXTRA_PATH:$PATH" "$PY" "$APP/ai_usage.py" || true

launchctl bootstrap "gui/$(id -u)" "$PLIST"
ok "launchd 등록: $LABEL (30분마다, 로그: $APP/collector.log)"
echo
pbcopy < "$APP/ai-usage.js" 2>/dev/null && COPIED=1 || COPIED=0
echo
echo "끝! 이제 아이폰에서:"
echo "  1) Scriptable → 오른쪽 위 + → 새 스크립트에 붙여넣기 → 제목을 'AI 사용량' 으로"
if [[ $COPIED == 1 ]]; then
  echo "     (위젯 스크립트를 맥 클립보드에 복사해 두었습니다. 같은 Apple ID 면 아이폰에서 바로 붙여넣기 됩니다)"
fi
echo "     붙여넣기가 안 되면 아이폰 Safari 로 이 주소를 열어 전체 선택 → 복사:"
echo "     $WIDGET_URL"
echo "  2) 홈화면에 Scriptable 중간 크기 위젯 추가 → 위젯 편집 → Script: AI 사용량"
