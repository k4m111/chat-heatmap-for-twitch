# Chat Heatmap for Twitch

**See at a glance where the chat went wild — and jump right there.**

**[Get it on the Chrome Web Store](https://chromewebstore.google.com/detail/chat-heatmap-for-twitch/lechknjkaonjjppfkmjabgdendhagead)** · [日本語](README.ja.md)

![The chat hill above the seek bar, with labels A to D](images/overview-en.png)

## When it helps

- **Finding the highlights of a long stream.** In a 10-hour VOD, the hype moments are marked so you can skip straight to them.
- **Catching up on a live stream.** When you rewind a live stream with the Twitch player, you can see where the chat got busy while you were away.
- **Watching the moments people clipped.** Clip marks show where viewers made clips, next to the chat activity around them.

## What you see

- **A. Chat hill** — right above the seek bar. Its height is the number of chat messages per minute. Hover it to see the time, the rate and a preview image.
- **B. Hype markers** — the busiest moments, numbered by rank and placed on top of the hill. Click one to start just before the rise (15 seconds by default).
- **C. Clip marks** — short teal lines where viewers made clips. Hover one to see its clips.
- **D. Hype moments list** — opened from the chart button in the player controls. Time, chat rate, most frequent chat and clips for each moment. Click a row to jump there.

![The hype moments list](images/list-en.png)

Switch to the **Clips** tab to see the most viewed clips of the video, and jump to where each one was made.

![The clips tab](images/clips-panel-en.png)

Make the hill taller by dragging its top edge, and it also shows a time scale and the peak rate.

![A taller hill with a time scale](images/tall-en.png)

## Install

| Where | How |
|---|---|
| Chrome Web Store | [Add to Chrome](https://chromewebstore.google.com/detail/chat-heatmap-for-twitch/lechknjkaonjjppfkmjabgdendhagead) |

Works in Chrome, and has been tested in Edge and Vivaldi. Other Chromium-based browsers should also work.

## Controls

| Do this | To |
|---|---|
| Click a hype marker | Play from just before the rise |
| Click the hill | Go to that time |
| <kbd>Shift</kbd> + click the hill | Go to just before the rise of that moment |
| Mouse wheel on the hill | Zoom in and out |
| Drag the hill | Move while zoomed in |
| Double-click the hill | Show the whole video |
| Drag the top edge of the hill | Change its height (double-click to reset) |
| Click the times below the hill | Switch the time format (from stream start / clock time) |
| <kbd>N</kbd> / <kbd>Shift</kbd> + <kbd>N</kbd> | Next / previous hype moment (changeable) |
| Right-click a row in the list | Copy a link to that moment |

## FAQ

**Why do the numbers change a little after I open a video?**
The hill is built quickly from a rough count first. The top moments are then counted again in detail, so ranks and numbers can shift until that finishes.

**What does "~" mean?**
The number is still an estimate. It is replaced by the exact count once that part has been counted.

**Nothing appears on a live stream.**
The hill appears on a live stream only while you are watching it from behind with the Twitch player's own rewind (available with Turbo or on some channels). On VODs it always appears.

**It says "Twitch is busy, waiting a moment".**
Twitch sometimes refuses requests for a short while. The extension pauses and continues by itself, usually within a minute.

**A moment says "Not measured".**
Twitch could not be read for that moment this time. It is measured again the next time you open the video.

**Are deleted messages counted?**
No. Messages removed by bans or timeouts are not in the chat replay, so they are not counted.

**It stopped working after a Twitch update.**
The extension reads the same data the Twitch website uses, not an official API. If Twitch changes how its site works, an update may be needed. Please open an issue.

## Privacy and permissions

Everything stays in your browser. Nothing is sent to the developer or anyone else, your Twitch login and cookies are not used, and message text and usernames are not stored. Details: [PRIVACY.md](PRIVACY.md).

| Permission | Why |
|---|---|
| `storage` | Keeps the chat counts of your latest 60 videos and your settings in your browser |
| `gql.twitch.tv` | Reads chat replay, clips and video information from Twitch |

The extension runs only on twitch.tv.

## Version history

- **1.0.2** — Fixed the start of a hype moment (the yellow line) sometimes being placed after its top on low, flat moments, which made a marker start playback after the peak.
- **1.0.1** — First release on the Chrome Web Store. Japanese name: チャット盛り上がりマップ for Twitch.
- **1.0.0** — first public release: chat hill, hype markers, clip marks, hype moments list, adjustable hill height, time formats, Japanese and English.

## Contact

Found a problem or have an idea? Please open an issue in this repository.

## License

All rights reserved. The source code is published so that you can check what the extension does; copying or redistributing it is not permitted. See [LICENSE](LICENSE).

Twitch is a trademark of Twitch Interactive, Inc. This is an unofficial extension made by an individual.
