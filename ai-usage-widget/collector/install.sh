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
CLAUDE_BIN="$(command -v claude || true)"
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
command -v agy >/dev/null && ok "Antigravity CLI(agy) 있음" || warn "agy 를 PATH 에서 못 찾음 — Gemini 칸이 'agy 없음'으로 표시됩니다"
[[ -f "${CODEX_HOME:-$HOME/.codex}/auth.json" ]] && ok "Codex 로그인 있음(ChatGPT)" || warn "Codex 로그인 없음 — 'codex login' 으로 ChatGPT 계정 로그인하세요"
[[ -d "$HOME/Library/Mobile Documents/iCloud~dk~simonbs~Scriptable" ]] && ok "iCloud Scriptable 폴더 있음" \
  || warn "iCloud 에 Scriptable 폴더가 아직 없습니다 — 아이폰에서 Scriptable 을 설치·한 번 실행하고, 맥이 같은 Apple ID 로 iCloud Drive 를 켰는지 확인하세요"

# ---------------------------------------------------------------- 4. 30분마다 실행
say "수집기 설치 · 30분마다 실행"
install -m 755 "$HERE/ai_usage.py" "$APP/ai_usage.py"
mkdir -p "$HOME/Library/LaunchAgents"
EXTRA_PATH="$(dirname "${CLAUDE_BIN:-/usr/bin/true}"):$(dirname "$(command -v agy || echo /usr/bin/true)"):$(dirname "$(command -v codex || echo /usr/bin/true)")"
cat > "$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key><array><string>$PY</string><string>$APP/ai_usage.py</string></array>
  <key>StartInterval</key><integer>1800</integer>
  <key>RunAtLoad</key><true/>
  <key>EnvironmentVariables</key><dict>
    <key>PATH</key><string>$EXTRA_PATH:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:$HOME/.local/bin</string>
  </dict>
  <key>StandardOutPath</key><string>$APP/collector.log</string>
  <key>StandardErrorPath</key><string>$APP/collector.log</string>
</dict></plist>
EOF
launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$PLIST"
ok "launchd 등록: $LABEL (30분마다, 로그: $APP/collector.log)"

say "지금 한 번 확인"
"$PY" "$APP/ai_usage.py" || true
echo
echo "끝! 아이폰 Scriptable 에 'AI 사용량.js' 를 넣고 홈화면에 중간 크기 위젯으로 추가하세요 (README 참고)."
