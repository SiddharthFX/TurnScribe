<p align="center">
  <img src="extension/icons/icon128.png" width="88" height="88" alt="">
</p>

<h1 align="center">TurnScribe</h1>

<p align="center">Save Google Meet’s live captions as a timestamped, speaker-labelled text file.</p>

<p align="center">
  <a href="#install-in-chrome">Install</a> ·
  <a href="#capture-a-meeting">Usage</a> ·
  <a href="#privacy">Privacy</a> ·
  <a href="#development">Development</a>
</p>

TurnScribe is a standalone Chrome extension for Google Meet. It uses the captions you already see in the call, works with a free Meet account, and keeps drafts on your device. It requires Chrome 120 or later and has no runtime dependencies or build step. [About Meet live captions](https://support.google.com/meet/answer/15077804?hl=en)

## What it does

- Captures live captions with Meet’s displayed speaker labels and timestamps relative to the start of capture.
- Updates turns as Meet revises its rolling captions and flushes the final turns when you press **Stop capture**.
- Keeps each capture in its own draft, including when you switch meetings or use multiple Meet tabs.
- Exports UTF-8 `.txt` files. Saved drafts remain available after you close the meeting tab or restart Chrome.

## Install in Chrome

1. Get the source by choosing **Code → Download ZIP** on GitHub and extracting it, or by running:

   ```sh
   git clone https://github.com/SiddharthFX/TurnScribe.git
   ```

2. Open `chrome://extensions`, turn on **Developer mode**, then click **Load unpacked**.
3. Select the `extension` folder containing [manifest.json](extension/manifest.json).
4. Pin **TurnScribe** from Chrome’s Extensions menu and refresh any Meet tab that was already open.

## Capture a meeting

1. Join the Google Meet call and let participants know you plan to save its captions.
2. Open TurnScribe and click **Start capture**. If the popup is waiting for captions, turn on **CC** in Meet.
3. Check that the turn count increases as people speak. You can close the popup while capture runs.
4. Click **Stop capture**, then **Download .txt**. To download or delete an earlier draft, open **Saved transcripts**.

Example export:

```text
TurnScribe transcript
Started 12/3/2026, 10:00:00 AM

[00:00:05] Maya Chen
The draft is ready for review.

[00:00:09] Alex Rivera
I’ll send my notes this afternoon.
```

## Privacy

| Area | Behaviour |
| --- | --- |
| Capture | Reads the visible Google Meet caption panel after you start capture. Stores caption text, displayed speaker labels, timestamps and the meeting code used to identify the draft. |
| Storage | Uses IndexedDB in the local Chrome profile. Drafts expire 24 hours after their last update and are removed during cleanup. You can delete them sooner from the popup. |
| Export | Writes a local UTF-8 text file through Chrome. The file contains the capture start time, turn timestamps, speaker labels and caption text. Downloaded files are separate from draft cleanup. |
| Network | TurnScribe makes no external requests and has no telemetry or upload path. Google Meet still provides the live captions. |
| Permissions | Access to `meet.google.com` reads the caption panel. The Chrome alarms permission schedules local draft cleanup. |

TurnScribe uses the labels Meet displays, including **You** for your own speech when that is the label shown. It can capture only the captions Meet renders after you start. Caption accuracy and speaker labels depend on Meet, and changes to its interface can affect capture.

## Development

The Chrome extension lives in [`extension/`](extension/). The tests use synthetic meeting data.

```sh
node --test tests/*.test.cjs
```

Open [`tests/browser.html`](tests/browser.html) locally in Chromium to run the capture and storage fixture. It exercises real DOM observation and IndexedDB with mocked Chrome extension messages. It covers caption revisions, duplicate display names, final-turn persistence, meeting isolation, draft deletion and expiry.

## License and attribution

[MIT](LICENSE). TurnScribe was built following an audit of [Meet Transcript Capture](https://github.com/vincelamm/gMeetTranscriptCapture) by Vincent Lammers. The original MIT notice is included.
