# TurnScribe for Chrome

TurnScribe saves the live captions you see in Google Meet as a timestamped, speaker-labelled text file. It uses standard Meet captions, which are available without a paid transcription plan.

## Install

1. Open `chrome://extensions` in Chrome 120 or later.
2. Turn on **Developer mode** and choose **Load unpacked**.
3. Select the folder containing this README and `manifest.json`. From the TurnScribe project, select `~/Documents/TurnScribe/extension`. From the ZIP, extract it first and select the resulting `TurnScribe` folder.
4. Pin TurnScribe from Chrome's Extensions menu. Refresh any Meet tab that was already open.

## Capture

1. Join your Meet call and let the participants know that you plan to save the captions.
2. Click TurnScribe in the toolbar and choose **Start capture**.
3. If the popup asks for captions, turn on **CC** in Meet. Check that the turn count increases once someone speaks.
4. Choose **Stop capture**, then **Download .txt**. Open **Saved transcripts** to retrieve or delete a draft after leaving the meeting.

The transcript uses the names Meet displays. Your turns may appear as **You**. TurnScribe captures captions from the time you start, so speech that Meet misses or never displays will be absent. If Meet changes its caption layout and the count stays at zero with CC on, that layout needs verification.

## Privacy and recovery

TurnScribe reads the visible caption panel. It keeps speaker labels, caption text, timestamps, and the meeting code used to identify the draft in your Chrome profile. The exported file contains text, speaker labels and timestamps. There is no audio recording, external service, update request or transcript upload.

Drafts survive tab closure and Chrome restarts. They become eligible for automatic deletion 24 hours after their last update. Chrome removes expired drafts on startup, when you open Saved transcripts, and during periodic cleanup while it is running. You can delete a draft immediately from **Saved transcripts**. Downloaded files follow your Chrome download settings and remain available until you remove them. Stop capture before closing or reloading the tab so pending caption updates can finish saving.
