# Greet

Little interactive greetings you send as a link. A **good morning** link opens a garden: the recipient draws the curtains, waters a plant until it blooms and finds a message. A **good night** link opens a balcony: they slide the door open, set a lantern free, catch fireflies and blow out a candle by actually blowing into the microphone.

Links are personal and short-lived: a morning link works until the sender's midnight, a night link until 6 AM.

## Run it locally

Requires Python 3 and Flask (developed on Flask 3.0).

```sh
pip install flask
python app.py
```

Open <http://127.0.0.1:5080/create>, make a greeting and open the link it gives you.

The garden can be watered from 6:00 AM and the night balcony opens from 6:00 PM to 6:00 AM, both in the visitor's local time. Outside those hours the page shows a countdown instead. To test at any hour, change your system clock or use your browser's time emulation.

## Tests

```sh
pip install pytest
python -m pytest
```

The tests use a temporary database, so they never touch `data/`.

## How it works

The server is small. It stores links, serves the pages and says whether a link has been opened. Everything else runs in the browser.

- **Links.** `/create` posts to `/api/links` with the recipient's name, an optional sender name, the kind (`morning` or `night`), the chosen message and the sender's local end time. The server checks that the end time is in the future and at most 26 hours away, so the expiry can't be edited in the URL. Each IP address can make 60 links an hour.
- **Opening.** `/g/<id>` renders `garden.html` or `night.html`. An expired link returns 410 with a friendly page. The first open is recorded so the sender's list on `/create` can show "Opened ✓".
- **Progress.** Each visitor's progress is kept in `localStorage` on their own device (`greet.v1` for the morning, `greet.night.v1` for the night). Reopening the link the same day picks up where they left off.
- **Look.** Garden layouts are seeded, so the same link looks the same every time. The night sky is seeded by date and link, and it shows the moon in its real phase for that night.
- **Sound.** All sound is made in the browser with the Web Audio API, so there are no audio files. It starts on the first tap, as browsers require. The 🔊 button mutes it, and the setting is shared by both pages.
- **Microphone.** The night page asks for the microphone when it opens. It only listens while the candle is waiting to be blown out, and for at most 45 seconds each time.

### After the morning greeting

Once the message has appeared, the garden stays playable:

- Swipe sideways, or press ← / →, to send a breeze through the plants.
- Tap a flower to release pollen and a small compliment.
- Close the message with ×, and bring it back with 💌.

## Pages and API

| Route | What it does |
|---|---|
| `GET /` | Short note that gardens are by invitation only |
| `GET /create` | Make a greeting link |
| `GET /g/<id>` | The greeting (morning garden or night balcony) |
| `POST /api/links` | Create a link; JSON body `{to, from, kind, msg, expires}` |
| `GET /api/links/status?ids=a,b` | `{id: opened}` for up to 50 ids, without names |

## Project layout

```
app.py              Flask app: routes, SQLite storage, link rules
test_app.py         tests (pytest)
templates/          create, garden, night, invite and expired pages
static/css/         garden.css (shared base), night.css
static/js/          garden.js, night.js: the two scenes
                    garden-sound.js, night-sound.js: their sounds
                    create.js: the /create page
                    messages.js, night-messages.js: the greeting messages
static/img/         icons and link-preview images
data/greet.db       SQLite database (created on first run, not in git)
```

Static files are linked through the `asset()` template helper. It adds the file's modification time to the URL, so browsers pick up changes right away.

## Configuration

| Variable | Default | Purpose |
|---|---|---|
| `GREET_DATA` | `./data` | Folder for the SQLite database |

The app trusts one reverse proxy in front of it (`ProxyFix`) for the client's IP address and scheme. Adjust this in `app.py` if you deploy it differently.

## Editing the content

- **Messages:** `static/js/messages.js` (morning) and `static/js/night-messages.js` (night). A link stores its message as an index into these lists. Add new messages at the end rather than reordering, so existing links keep their message.
- **Compliments** shown when tapping a flower: the `COMPLIMENTS` list in `static/js/garden.js`.
- **Timing:** `WAKE_HOUR` and `WATER_SECONDS` in `garden.js`. `OPEN_HOUR`, `CLOSE_HOUR`, and the number of fireflies (`NEED` and `SPAWN`) in `night.js`.
