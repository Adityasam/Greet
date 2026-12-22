import os
import tempfile
import time

os.environ['GREET_DATA'] = tempfile.mkdtemp()
import app as greet  # noqa: E402

c = greet.app.test_client()


def make(to='Maa', frm='Aditya', expires=None, client=c):
    return client.post('/api/links', json={'to': to, 'from': frm, 'expires': expires or time.time() + 3600})


def test_pages():
    for url in ['/', '/create']:
        assert c.get(url).status_code == 200
    home = c.get('/').get_data(as_text=True)
    assert 'blooms by invitation' in home and 'garden.js' not in home        # no garden without a link
    assert c.get('/g/nope').status_code == 404 and c.get('/g/aaaaaaa').status_code == 404


def test_link_lifecycle():
    r = make()
    assert r.status_code == 200
    link = r.get_json()
    assert link['url'].endswith('/g/' + link['id']) and link['to'] == 'Maa'
    page = c.get(f"/g/{link['id']}").get_data(as_text=True)
    assert 'Good morning, Maa' in page and 'data-from="Aditya"' in page
    assert c.get(f"/api/links/status?ids={link['id']}").get_json() == {link['id']: True}   # marked opened
    greet.q('UPDATE links SET expires_at = ? WHERE id = ?', int(time.time()) - 1, link['id'])
    r = c.get(f"/g/{link['id']}")
    assert r.status_code == 410 and 'has wilted' in r.get_data(as_text=True) and 'Ask Aditya' in r.get_data(as_text=True)


def test_validation():
    assert make(to='  ').status_code == 400                                     # name required
    assert make(expires=time.time() - 10).status_code == 400                    # already past
    assert make(expires=time.time() + 30 * 3600).status_code == 400             # longer than a day
    assert make(expires='soon').status_code == 400
    link = make(to='<b>Priya</b>   Sharma' + 'x' * 80).get_json()
    assert link['to'].startswith('bPriya/b Sharma') and len(link['to']) == 40     # cleaned + capped
    assert '<b>' not in c.get(f"/g/{link['id']}").get_data(as_text=True).split('<body')[1].split('<main')[0]


def test_rate_limit():
    other = greet.app.test_client()
    env = {'REMOTE_ADDR': '10.9.9.9'}
    codes = [other.post('/api/links', json={'to': 'A', 'expires': time.time() + 600}, environ_base=env).status_code
             for _ in range(greet.LINKS_PER_IP_HOUR + 1)]
    assert codes[-1] == 429 and codes[0] == 200


def test_link_keeps_chosen_message():
    link = c.post('/api/links', json={'to': 'Maa', 'msg': 42, 'expires': time.time() + 600}).get_json()
    assert link['msg'] == 42 and 'data-msg="42"' in c.get(f"/g/{link['id']}").get_data(as_text=True)
    for bad in (-1, 99999, 'x', 1.5, None):           # missing / invalid: the recipient's device picks one
        link = c.post('/api/links', json={'to': 'Maa', 'msg': bad, 'expires': time.time() + 600}).get_json()
        assert link['msg'] is None and 'data-msg=""' in c.get(f"/g/{link['id']}").get_data(as_text=True)


def test_night_links():
    night = c.post('/api/links', json={'to': 'Maa', 'kind': 'night', 'msg': 3, 'expires': time.time() + 20 * 3600}).get_json()
    assert night['kind'] == 'night'
    page = c.get(f"/g/{night['id']}").get_data(as_text=True)
    assert 'Good night, Maa' in page and 'night.js' in page and 'garden.js' not in page
    greet.q('UPDATE links SET expires_at = ? WHERE id = ?', int(time.time()) - 1, night['id'])
    assert 'This good night has passed' in c.get(f"/g/{night['id']}").get_data(as_text=True)
    odd = c.post('/api/links', json={'to': 'A', 'kind': 'evening', 'expires': time.time() + 600}).get_json()
    assert odd['kind'] == 'morning'                                              # unknown kind -> morning
