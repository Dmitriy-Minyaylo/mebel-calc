#!/bin/sh
# Сборка:
#   dist/index.html  — одна страница для артефакта Claude;
#   site/            — сайт для GitHub Pages (PWA: иконка на экран, офлайн, PDF без CDN).
cd "$(dirname "$0")"
mkdir -p dist site/vendor
python3 -I - <<'PY'
import re, time, json, hashlib, glob
build = 'v' + str(int(time.time()))
src = open('index.src.html').read()
core = open('core.js').read()
vers = open('versions.js').read()
page = src.replace('/*CORE*/', core + '\n' + open('bazis.js').read() + '\n' + open('uk.js').read() + '\n' + open('share.js').read() + '\n' + open('biz.js').read() + '\n' + open('quick.js').read() + '\n' + open('planner.js').read() + '\n' + open('changes.js').read() + '\n' + vers)
open('dist/index.html', 'w').write(page.replace('<!--PWA-->', ''))
open('site/index.html', 'w').write(page.replace('<!--PWA-->', open('pwa/head.html').read().replace('__BUILD__', build)))
open('site/version.json', 'w').write(json.dumps({'build': build, 'v': re.search(r"v: '([\d.]+)'", vers).group(1)}))
open('site/sw.js', 'w').write(open('pwa/sw.js').read().replace('__VERSION__', build).replace('__VENDOR__', hashlib.sha256(b''.join(open(f, 'rb').read() for f in sorted(glob.glob('vendor/*.js')))).hexdigest()[:10]))
open('site/manifest.webmanifest', 'w').write(open('pwa/manifest.webmanifest').read())
PY
cp pwa/icon-192.png pwa/icon-512.png site/
cp vendor/*.js site/vendor/
