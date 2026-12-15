---
status: accepted
date: 2026-12-16
decision-makers: project author
---

# A conductor moves the picture knobs to fit the music

## Context and Problem Statement

Smoothing, Focus, Spread, Boost, Tilt and Punch decide how the picture reacts to the music. Songs differ, so values that fit one song are wrong for the next, and most visitors never touch them. The old AI that set them was removed because it had no real target to learn from ([0007](0007-an-ai-tunes-the-picture-for-you.md)).

## Considered Options

1. A Conductor that follows plain rules, not AI, on from the start, that the visitor can turn off.
2. The same Conductor, off until the visitor turns it on.
3. Keep the knobs set by hand only.

## Decision Outcome

Chosen option: "A Conductor on from the start", because the picture should fit every song without the visitor learning six audio knobs, and the visitor's own values are never lost.

1. The Conductor is not an AI and is never called one; it sits with the AI splitter in the **Automation** section.
2. While it is on, it moves the six knobs by itself during the song, the sliders show its values and are locked, and it starts over with every new song.
3. Turning it off brings back the visitor's own values exactly; it never overwrites them.
4. This is the one exception to [0013](0013-the-app-never-changes-your-choices.md) point 1: the Conductor moves the picture knobs, never the AI, model, rate, quality or recording, and only while the visitor leaves it on.

### Consequences

- Good, because each song gets a fitting picture with no tuning.
- Bad, because a visitor who wants fixed knobs must find the switch and turn it off.

### Confirmation

Play two different songs: the sliders under Visualization move by themselves and are locked. Turn the Conductor off: the sliders return to the visitor's own values and unlock.

## More Information

- Confidence: Stated
- Supersedes: [0007](0007-an-ai-tunes-the-picture-for-you.md)
- Evidence: CHANGELOG 3.11.0; README.md:13; release naming choices, 2026-12-16
