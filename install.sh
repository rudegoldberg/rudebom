#!/usr/bin/env bash
# Symlink pillbox.js/css into the InteractiveHtmlBom plugin as web/user.js + web/user.css.
# Usage: ./install.sh            install (or re-install after a plugin update)
#        ./install.sh --remove   remove the symlinks
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"

shopt -s nullglob
dirs=(~/.local/share/kicad/*/3rdparty/plugins/org_openscopeproject_InteractiveHtmlBom/web)
[ ${#dirs[@]} -gt 0 ] || { echo "InteractiveHtmlBom plugin not found under ~/.local/share/kicad/*/3rdparty/plugins"; exit 1; }

for web in "${dirs[@]}"; do
  for pair in "pillbox.js:user.js" "pillbox.css:user.css"; do
    src="$here/${pair%%:*}"; dst="$web/${pair##*:}"
    if [ "${1:-}" = "--remove" ]; then
      if [ -L "$dst" ]; then rm "$dst"; echo "removed  $dst"; fi
      continue
    fi
    if [ -e "$dst" ] && [ ! -L "$dst" ]; then
      mv "$dst" "$dst.bak.$(date +%s)"; echo "backed up existing $dst"
    fi
    ln -sfn "$src" "$dst"; echo "linked   $dst -> $src"
  done
done
[ "${1:-}" = "--remove" ] || echo "Done. Regenerate your ibom.html to pick it up."
