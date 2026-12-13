#!/bin/sh
# Сборка:
#   dist/index.html  — одна страница для артефакта Claude;
#   site/            — сайт для GitHub Pages (PWA: иконка на экран, офлайн, PDF без CDN).
cd "$(dirname "$0")"
mkdir -p dist site/vendor
python3 -I - <<'PY'
import time
src = open('index.src.html').read()
core = open('core.js').read()
page = src.replace('/*CORE*/', core)
open('dist/index.html', 'w').write(page.replace('<!--PWA-->', ''))
open('site/index.html', 'w').write(page.replace('<!--PWA-->', open('pwa/head.html').read()))
open('site/sw.js', 'w').write(open('pwa/sw.js').read().replace('__VERSION__', 'v' + str(int(time.time()))))
open('site/manifest.webmanifest', 'w').write(open('pwa/manifest.webmanifest').read())
PY
cp pwa/icon-192.png pwa/icon-512.png site/
cp vendor/html2canvas.min.js vendor/jspdf.umd.min.js site/vendor/
