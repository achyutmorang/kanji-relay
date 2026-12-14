# Learn with Anki Desktop

1. Open the Anki profile containing **JAPANESE MASTER → Kanji Relay**. Enable AnkiConnect with support for its `/api/v1` reviewer API and restart Anki if you just enabled it.
2. From the Kanji Relay directory run `node tools/anki-learn-server.cjs`. If your local AnkiConnect uses an API key, supply it in the `KANJI_RELAY_ANKI_KEY` environment variable. The key stays on your computer.
3. Open [the local Learn screen](http://127.0.0.1:8877/#Learn), choose a deck, and start reviewing. You can continue as a guest because review history belongs to the open Anki profile.

The companion is available on the computer running Anki Desktop. The deck picker lists the Kanji Relay hierarchy from Anki. Anki decides which cards are due and which ratings and intervals to offer. Use **Sync** in Anki Desktop and AnkiMobile to carry reviews between devices.

The hosted site's built-in scheduler and its Firebase history are separate. Use the Anki companion for reviews you want recorded in Anki.
