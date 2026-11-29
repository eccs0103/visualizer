---
status: accepted
date: 2026-11-30
decision-makers: project author
---

# A finished playlist returns to its first song and waits

## Context and Problem Statement

A "Play once" playlist, or a shuffle pass, ends after its last song. The studio then unloaded the song and showed the line meant for an empty playlist, while the playlist still listed every song. Play did nothing visible.

## Considered Options

1. Go back to the first song of the list, stopped, with its name on screen.
2. Keep unloading the song and show the empty-playlist line.
3. Unload the song and say "Playlist finished, press play to start again".
4. Stay on the last song, stopped at its end.

## Decision Outcome

Chosen option: "Back to the first song", because popular music players finish this way, so the studio behaves the way visitors already expect.

1. When a "Play once" playlist plays its last song to the end, the first song of the list is shown, stopped at its start.
2. A shuffle pass ends the same way, and the next play starts a new pass.
3. Play starts the list again from the first song.
4. The stage, the playlist and a reload all show the same song.
5. "Repeat track" and "Loop playlist" keep playing, as before.

### Consequences

- Good, because the screen always tells the truth about the playlist and Play always works.
- Bad, because the end of the list is shown by the first song's name and a stopped player, not in words.

### Confirmation

Play a "Play once" list of two songs to the end: the first song's name shows at 00:00, stopped, and the playlist marks it. Reload: the same. Press play: the first song plays, then the second.

## More Information

- Confidence: Stated
- Evidence: local notes; studio user-traverse review, 2026-11-30
