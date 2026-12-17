#!/usr/bin/env python3
"""Set the build token in index.html and stamp every asset reference with it.

GitHub Pages serves assets with cache-control max-age=600 and the script tags
carry no version, so a browser can keep running an old bundle after a deploy.
This rewrites one token in two places: the APTD_BUILD value the app shows in
its footer, and the ?v= on every local script and stylesheet.

Run it as the last step before zipping. Usage:
    python3 tools/bump-build.py            # token from the current time
    python3 tools/bump-build.py 20261217-2200
"""
import io, os, re, sys, datetime

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PAGE = os.path.join(ROOT, "index.html")

token = sys.argv[1] if len(sys.argv) > 1 else datetime.datetime.now().strftime("%Y%m%d-%H%M")
if not re.fullmatch(r"[0-9A-Za-z._-]{4,40}", token):
    sys.exit("token must be 4-40 letters, digits, dot, dash or underscore")

s = io.open(PAGE, encoding="utf-8").read()

m = re.search(r'window\.APTD_BUILD\s*=\s*"([^"]*)"', s)
if not m:
    sys.exit("index.html has no window.APTD_BUILD line")
old = m.group(1)

s = s.replace('window.APTD_BUILD="%s"' % old, 'window.APTD_BUILD="%s"' % token)
s = s.replace("?v=%s" % old, "?v=%s" % token)
# any reference still without a token gets one
s = re.sub(r'(src="\./assets/js/[^"?]+\.js)"', lambda x: x.group(1) + "?v=" + token + '"', s)
s = re.sub(r'(href="\./assets/css/[^"?]+\.css)"', lambda x: x.group(1) + "?v=" + token + '"', s)
s = re.sub(r'(src="\./config\.js)"', lambda x: x.group(1) + "?v=" + token + '"', s)

io.open(PAGE, "w", encoding="utf-8").write(s)
print("build token: %s  (%d asset references stamped)" % (token, s.count("?v=" + token)))
