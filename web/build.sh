#!/bin/sh
# Сборка:
#   dist/index.html  — одна страница для артефакта Claude;
#   site/            — сайт для GitHub Pages (PWA: иконка на экран, офлайн, PDF без CDN).
cd "$(dirname "$0")"
mkdir -p dist site/vendor
python3 -I - <<'PY'
import time, json
build = 'v' + str(int(time.time()))
src = open('index.src.html').read()
core = open('core.js').read()
page = src.replace('/*CORE*/', core + '\n' + open('bazis.js').read())
open('dist/index.html', 'w').write(page.replace('<!--PWA-->', ''))
open('site/index.html', 'w').write(page.replace('<!--PWA-->', open('pwa/head.html').read().replace('__BUILD__', build)))
open('site/version.json', 'w').write(json.dumps({'build': build}))
open('site/sw.js', 'w').write(open('pwa/sw.js').read().replace('__VERSION__', build))
open('site/manifest.webmanifest', 'w').write(open('pwa/manifest.webmanifest').read())
PY
cp pwa/icon-192.png pwa/icon-512.png site/
cp vendor/*.js site/vendor/
