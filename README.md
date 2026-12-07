<p align="center"><img src="docs/icon.png" width="128" alt="SAFARI Shield icon"></p>

# SAFARI Shield

A privacy and focus extension for Safari on macOS. It blocks ads and trackers, rejects cookie banners, removes YouTube Shorts, and adds a daily nature wallpaper to your new tab page. Everything runs locally. It has no accounts, no analytics and no server.

## Features

**Privacy**
- Ad and tracker blocking through a Safari content blocker (about 110 rules, list in [`Shield/trackers.txt`](Shield/trackers.txt)).
- Auto-rejects cookie banners (OneTrust, Cookiebot, Didomi and others) and hides the rest.
- Strips tracking parameters (`utm_*`, `fbclid`, `gclid`, and similar) from the address bar and links.
- Toolbar badge showing how many known tracker hosts a page tried to load. It counts script, image and frame tags, so it can miss requests made from inside scripts.

**YouTube**
- Blocks Shorts (shelves, sidebar entry, search results) and redirects `/shorts/ID` to the normal player.
- Hides promo banners and ad slots around the player.
- Pauses the video when the tab is hidden and resumes it when you return.

**Productivity**
- Dark mode for any site, per site (`⌥⇧D`).
- Reader view with light, sepia and dark themes (`⌥⇧R`).
- Tab search, close duplicate tabs (`⌥⇧X`), save and restore tab groups (`⌥⇧S`), jump to the previous tab (`⌥⇧Q`).
- **Study tracker and streaks:** counts time on YouTube lectures (only while the video plays) and study sites (only while you are active). A day with 1 hour or more extends your streak. A local dashboard shows a GitHub-style heatmap, streaks, sessions and a 7-day chart. See below.
- Working-hours tracker: time per site, counted only inside the hours you set.
- New tab page with a different nature photo each day from [Wikimedia Commons](https://commons.wikimedia.org/) featured pictures, a clock, quick notes and a to-do list.

## Study tracker

Open it from the popup (Study ▸ Open study dashboard) or the streak pill on the new tab page. All data stays in Safari's extension storage.

- **YouTube:** time counts only while a video plays in a visible tab, never during ads or on Shorts. A video counts as a lecture when its YouTube category is Education, when it is over 10 minutes with words like "lecture" or "course" in the title, or when it is a 30+ minute Science & Technology video. The popup explains why a video did or did not count, and lets you override a video or a channel.
- **Study sites:** coursera.org, leetcode.com, khanacademy.org and others (editable) count while you scroll, type or click. Idle time stops after 90 seconds.
- **Streak:** a day counts when it reaches your goal (default 60 minutes). Today never breaks a streak before midnight.
- **Dashboard:** heatmap of the last year (click a day for its breakdown and sessions), current and longest streak, week and year totals, longest focus session, and export/import of your data as JSON.

## Local AI (optional)

SAFARI Shield can use [LFM3-1.7B](https://huggingface.co/LiquidAI/LFM3-1.7B) (4-bit, 1.1 GB) running on your own Mac through `llama.cpp`. It does two jobs, and nothing leaves your machine.

- **Lecture detection:** for each YouTube video it reads the title, channel, category, length and description and decides whether it is study material. It answers once per video and the answer is cached. If the model is off, the keyword rules above decide. In a 14-video test it got 13 right and mistook one nursery-rhyme video for a lecture. Use the popup override when it is wrong.
- **Behaviour insights:** the dashboard labels your day (Deep focus, Steady, Scattered, Distracted) from plain numbers: focus ratio, tab switches per hour, longest session and time on distraction sites. The model then writes a short coaching note from those numbers. The label itself does not depend on the model. Small models can misread numbers, so treat the note as a prompt to look at the charts, not as fact.

Setup (needs Homebrew, about 1.1 GB download):

```sh
./llm/setup.sh     # installs llama.cpp, downloads the model, creates an API key
./llm/start.sh     # starts the server on 127.0.0.1:8081 (about 1.3 GB of RAM while running)
./llm/stop.sh
```

Then paste the key printed by setup (also in `~/.safari-shield/llm.key`) into the dashboard under Settings > Local AI. The server only listens on localhost and rejects requests without the key, so web pages cannot use it. On an 8 GB Mac, stop the server when you are not using it.

## Build and install

You need macOS 14 or later, Safari, and the Xcode command line tools (`xcode-select --install`). Full Xcode is not required.

```sh
git clone https://github.com/threatthriver/safari-shield.git
cd safari-shield
./build.sh
mkdir -p ~/Applications && cp -R build/SafariShield.app ~/Applications/
open ~/Applications/SafariShield.app
```

The app is signed ad hoc, so it only runs on the Mac that built it. Then:

1. Safari ▸ Settings ▸ Advanced: tick "Show features for web developers".
2. Develop ▸ Allow Unsigned Extensions (Safari asks again after each restart).
3. Safari ▸ Settings ▸ Extensions: enable **SAFARI Shield** and **SAFARI Shield Blocker**, and allow SAFARI Shield on all websites.
4. Safari ▸ Settings ▸ General: set new windows and tabs to "Extension New Tab Page".

If you fork this, change the bundle IDs (`com.aniket.SafariShield*`) in `App/Info.plist`, `Handler/Info.plist`, `Blocker/Info.plist` and `App/main.swift`.

## Layout

| Path | What it is |
| --- | --- |
| `Extension/Resources/` | Web extension: manifest, content scripts, popup, new tab page |
| `Handler/`, `Blocker/`, `App/` | Small Swift targets: extension handler, content blocker, host app |
| `Shield/` | `trackers.txt` and `generate.py`, which produce the blocker rules and the page-side tracker list |
| `Icon/` | Icon generator (`make_icon.swift`) and output |
| `build.sh` | Builds and signs everything with `swiftc` and `codesign` |

## Privacy

The extension sends no data anywhere. The only network request it makes itself is to `commons.wikimedia.org` for the daily wallpaper. Settings, notes and time data stay in Safari's extension storage.

## Contributing

Issues and pull requests are welcome. Good first changes are new tracker hosts in `Shield/trackers.txt` and new cookie-banner selectors in `Extension/Resources/site.js` and `site.css`. YouTube changes its markup often, so Shorts and promo selectors in `youtube.css` need regular updates.

## License

[MIT](LICENSE)
