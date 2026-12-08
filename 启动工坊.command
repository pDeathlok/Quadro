#!/bin/zsh
set -eu
cd -- "${0:A:h}"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
url=http://127.0.0.1:4317
if /usr/bin/curl -fsS --max-time 2 "$url/api/v1/health" 2>/dev/null | /usr/bin/grep -Fq '"app":"quadro-workshop"'; then
  exec /usr/bin/open "$url"
fi
if ! command -v node >/dev/null 2>&1; then
  echo "启动工坊需要 Node.js。"
  exit 1
fi
exec node server.mjs --open
