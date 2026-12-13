#!/bin/zsh
set -eu
cd -- "${0:A:h}"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
url="http://127.0.0.1:${QUADRO_PORT:-4317}"
if /usr/bin/curl -fsS --max-time 2 "$url/api/v1/health" 2>/dev/null | /usr/bin/grep -Fq '"app":"quadro-workshop"'; then
  exec /usr/bin/open "$url"
fi
if ! command -v node >/dev/null 2>&1; then
  echo "请安装 Node.js 22.12 或更新版本（含 npm），然后重新打开。"
  exit 1
fi
if [[ ! -f frontend/dist/index.html ]]; then
  if ! command -v npm >/dev/null 2>&1; then
    echo "首次启动需要 npm。请安装包含 npm 的 Node.js 发行包。"
    exit 1
  fi
  npm run setup
fi
exec node server.mjs --open
