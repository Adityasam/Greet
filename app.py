"""Greet: an interactive good-morning garden (greet.yosavi.com).

The whole experience runs in the browser (static/js/garden.js) and keeps its state in localStorage. The server only
does two things:
- serves the garden at /g/<id> (a greeting addressed to someone); / just says gardens are by invitation
- creates greeting links that work only until midnight of the day they were made (the sender's local midnight,
  sent by the browser and clamped here), so the expiry can't be edited in the URL.
"""
import os
import re
import secrets
import sqlite3
import time
from contextlib import closing

from flask import Flask, abort, jsonify, render_template, request
from werkzeug.middleware.proxy_fix import ProxyFix

ROOT = os.path.dirname(os.path.abspath(__file__))
DATA = os.environ.get('GREET_DATA', os.path.join(ROOT, 'data'))
DB = os.path.join(DATA, 'greet.db')
os.makedirs(DATA, exist_ok=True)

app = Flask(__name__)
app.config['MAX_CONTENT_LENGTH'] = 16 * 1024
app.wsgi_app = ProxyFix(app.wsgi_app, x_for=1, x_proto=1)

LINK_ID_ALPHABET = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789'
LINK_ID_RE = re.compile(f'[{LINK_ID_ALPHABET}]{{7}}')
MAX_LINK_HOURS = 26          # a link made just after midnight in the furthest timezone still ends that day
KINDS = ('morning', 'night')  # morning links end at the sender's midnight, night links at their next 6 AM
LINKS_PER_IP_HOUR = 60


def q(sql, *args, one=False):
    with closing(sqlite3.connect(DB)) as c, c:
        c.row_factory = sqlite3.Row
        rows = [dict(r) for r in c.execute(sql, args)]
    return (rows[0] if rows else None) if one else rows


with closing(sqlite3.connect(DB)) as _c, _c:
    _c.execute('PRAGMA journal_mode = WAL')
    _c.executescript('''
    CREATE TABLE IF NOT EXISTS links (
        id TEXT PRIMARY KEY, to_name TEXT NOT NULL, from_name TEXT NOT NULL DEFAULT '',
        expires_at INTEGER NOT NULL,            -- unix seconds: the sender's local midnight
        created_at INTEGER NOT NULL, ip TEXT, opened_at INTEGER);
    CREATE INDEX IF NOT EXISTS links_ip ON links (ip, created_at);
    ''')
    # columns added after launch
    if 'msg' not in {r[1] for r in _c.execute('PRAGMA table_info(links)')}:
        _c.execute('ALTER TABLE links ADD COLUMN msg INTEGER')   # message chosen on /create (NULL: recipient's device picks)
    if 'kind' not in {r[1] for r in _c.execute('PRAGMA table_info(links)')}:
        _c.execute("ALTER TABLE links ADD COLUMN kind TEXT NOT NULL DEFAULT 'morning'")   # morning garden / night balcony


def clean_name(value, limit=40):
    """Plain, single-line display name (HTML is escaped by Jinja anyway)."""
    value = re.sub(r'\s+', ' ', str(value or '')).strip()
    return re.sub(r'[<>{}\[\]\\]', '', value)[:limit]


@app.after_request
def headers(resp):
    resp.headers.setdefault('X-Content-Type-Options', 'nosniff')
    resp.headers.setdefault('Referrer-Policy', 'same-origin')
    return resp


@app.template_global()
def asset(filename):
    """Static URL with the file's mtime so browsers pick up a new version right away."""
    v = int(os.path.getmtime(os.path.join(app.static_folder, filename)))
    return f'/static/{filename}?v={v}'


@app.get('/')
def home():
    # gardens are only shared as personal links (/g/<id>); the bare address politely says so
    return render_template('invite.html')


@app.get('/g/<link_id>')
def greeting(link_id):
    if not LINK_ID_RE.fullmatch(link_id):
        abort(404)
    link = q('SELECT * FROM links WHERE id = ?', link_id, one=True) or abort(404)
    if time.time() >= link['expires_at']:
        return render_template('expired.html', link=link), 410
    if not link['opened_at']:
        q('UPDATE links SET opened_at = ? WHERE id = ? AND opened_at IS NULL', int(time.time()), link_id)
    return render_template('night.html' if link['kind'] == 'night' else 'garden.html', link=link)


@app.get('/create')
def create_page():
    return render_template('create.html')


@app.post('/api/links')
def create_link():
    body = request.get_json(silent=True) or {}
    to_name, from_name = clean_name(body.get('to')), clean_name(body.get('from'))
    if not to_name:
        return jsonify(error="Please add the name of the person you're greeting."), 400
    now = time.time()
    try:
        expires = int(float(body.get('expires')))
    except (TypeError, ValueError):
        expires = 0
    kind = body.get('kind') if body.get('kind') in KINDS else 'morning'
    # the browser sends its local end time (midnight, or 6 AM for a night); in the future and within a (long) day
    if not now < expires <= now + MAX_LINK_HOURS * 3600:
        return jsonify(error='Your device clock looks off. Please check the date and time.'), 400
    msg = body.get('msg')
    msg = msg if isinstance(msg, int) and 0 <= msg < 10000 else None    # index into (night-)messages.js
    recent = q('SELECT COUNT(*) AS n FROM links WHERE ip = ? AND created_at > ?', request.remote_addr, int(now) - 3600,
               one=True)['n']
    if recent >= LINKS_PER_IP_HOUR:
        return jsonify(error='Too many greetings in an hour. Please try again a little later.'), 429
    for _ in range(5):
        link_id = ''.join(secrets.choice(LINK_ID_ALPHABET) for _ in range(7))
        try:
            q('INSERT INTO links (id, to_name, from_name, expires_at, created_at, ip, msg, kind) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
              link_id, to_name, from_name, expires, int(now), request.remote_addr, msg, kind)
            break
        except sqlite3.IntegrityError:
            continue
    else:
        abort(500)
    return jsonify(id=link_id, url=request.host_url.rstrip('/') + f'/g/{link_id}', to=to_name, expires=expires, msg=msg,
                   kind=kind)


@app.get('/api/links/status')
def link_status():
    """Opened yet? For the sender's 'today's greetings' list (ids only, no names returned)."""
    ids = [i for i in request.args.get('ids', '').split(',') if LINK_ID_RE.fullmatch(i)][:50]
    if not ids:
        return jsonify({})
    rows = q(f'SELECT id, opened_at FROM links WHERE id IN ({",".join("?" * len(ids))})', *ids)
    return jsonify({r['id']: bool(r['opened_at']) for r in rows})


@app.errorhandler(404)
def not_found(e):
    return render_template('expired.html', link=None), 404


if __name__ == '__main__':
    app.run(debug=True, port=5080)
