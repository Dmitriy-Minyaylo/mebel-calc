#!/usr/bin/env python3
"""Макет «15 идей». Расчёт и 3D берутся из приложения (web/), сайт не меняется.
Сборка: python3 -I mock/ideas-15/build.py  ->  mock/ideas-15/dist/index.html"""
import re, os
here = os.path.dirname(os.path.abspath(__file__)); web = os.path.join(here, '..', '..', 'web')
rd = lambda *p: open(os.path.join(*p), encoding='utf-8').read()
app = rd(web, 'index.src.html')
def fn(name):
    m = re.search(r'^function ' + name + r'\(.*?^}', app, re.S | re.M); one = re.search(r'^function ' + name + r'\(.*}$', app, re.M)
    return one.group(0) if one and one.start() == m.start() else m.group(0)
engine = '\n'.join([next(l for l in app.split('\n') if l.startswith('const FACADE')), 'const HOLE = {}; let showEdges = false;'] + [fn(n) for n in ['hexRgb', 'inPoly', 'hull2d', 'hullsOverlap', 'depthOrder', 'draw3d']])
js = '\n'.join([rd(web, 'core.js'), rd(web, 'bazis.js'), rd(web, 'quick.js'), engine, '{', rd(here, 'app.js'), rd(here, 'ideas.js'), rd(here, 'run.js'), '}'])
out = rd(here, 'page.html').replace('/*CSS*/', rd(here, 'style.css')).replace('/*JS*/', js.replace('</script', '<\\/script'))
os.makedirs(os.path.join(here, 'dist'), exist_ok=True); open(os.path.join(here, 'dist', 'index.html'), 'w', encoding='utf-8').write(out); print(len(out))
