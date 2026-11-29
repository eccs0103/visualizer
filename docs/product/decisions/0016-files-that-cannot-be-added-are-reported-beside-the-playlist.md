---
status: accepted
date: 2026-11-30
decision-makers: project author
---

# A file that can't be added is reported beside the playlist button

## Context and Problem Statement

Visitors drop files anywhere on the page. A file that is not a playable song, or a lyrics file with no song of the same name, used to vanish without a word. A message inside the playlist alone is missed when the playlist is closed.

## Considered Options

1. A warning on the main screen beside the playlist button, which opens the playlist.
2. A message only inside the playlist.
3. Open the playlist by itself when a file fails.
4. Show it in the existing warning at the settings button.

## Decision Outcome

Chosen option: "A warning beside the playlist button", because problems belong next to the panel that solves them: the warning by the settings button is for settings problems, so playlist problems get their own warning on the playlist side.

1. A file that can't be added is never dropped silently.
2. The main screen shows "Not added:" and the file's name beside the playlist button, in the same style as the settings warning.
3. Choosing the warning opens the playlist, which says in plain words why the file was not added.
4. The warning goes away only once the playlist has been seen; when several files fail, it counts them and the playlist names each one.
5. Nothing opens by itself, and the picture stays uncovered.

### Consequences

- Good, because the visitor learns at once that a drop failed, and why, without losing the picture.
- Bad, because on a narrow phone a long file name is cut short in the warning; the full name is in the playlist.

### Confirmation

Close the playlist and drop a PDF on the page: "Not added:" and its name appear beside the playlist button. Choose it: the playlist opens with the reason. Close the playlist: the warning is gone.

## More Information

- Confidence: Stated
- Evidence: local notes; studio user-traverse review, 2026-11-30
