#!/bin/sh
# Renders README.md like GitHub does (GitHub markdown API) into readme-preview.html,
# with the images from the local docs/assets, so unpushed screenshots show too.
set -e
cd "$(dirname "$0")/.."
body=$(gh api markdown -f mode=gfm -f context=citoki/ebusd-time-program -F text=@README.md \
  | sed 's#https://raw.githubusercontent.com/citoki/ebusd-time-program/main/docs/assets/#docs/assets/#g')
cat > readme-preview.html <<HTML
<!doctype html><html><head><meta charset="utf-8"><title>README preview</title>
<link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/github-markdown-css/5.8.1/github-markdown.min.css">
<style>body{margin:0;padding:32px;background:#0d1117}.markdown-body{max-width:1012px;margin:0 auto;padding:32px;border-radius:6px}</style>
</head><body><article class="markdown-body">$body</article></body></html>
HTML
echo "readme-preview.html written"
