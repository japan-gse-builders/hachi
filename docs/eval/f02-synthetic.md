# F02 answer clips on synthetic calls

SYNTHETIC: 10 made-up people, 15 calls each (seed 2026), synthesised with Cloud TTS. Each call asks that day's two set
questions. Replies vary as `eval/set-questions.ts` describes: plain, around the answer, hedged, after an aside, after asking Hachi to repeat
the question, and, for yes-or-no questions, sometimes barging in over its end. Replies that settle nothing are left out here.

The answers come from the script, not from Gemini: this measures only whether `answerClips` finds each answer in the recording. A clip
counts as on the answer when it contains the start of that reply and no other reply starts before it in the clip.

Turn times are stamped as the live transcript stamps them, on arrival, as measured on the real calls in production: Hachi's about when
they are heard, the resident's as they finish and Hachi starts to reply. Stressed times are worse than anything measured.

## By transcript timing

| | Answers | Clip on the answer | Clip on another reply | No clip |
|---|---:|---:|---:|---:|
| Exact | 277 | 277 (100.0%) | 0 (0.0%) | 0 (0.0%) |
| As live | 277 | 277 (100.0%) | 0 (0.0%) | 0 (0.0%) |
| Stressed | 277 | 277 (100.0%) | 0 (0.0%) | 0 (0.0%) |

## By reply, with turn times as live

| | Answers | Clip on the answer | Clip on another reply | No clip |
|---|---:|---:|---:|---:|
| Barged in over the question | 30 | 30 (100.0%) | 0 (0.0%) | 0 (0.0%) |
| plain | 102 | 102 (100.0%) | 0 (0.0%) | 0 (0.0%) |
| around | 70 | 70 (100.0%) | 0 (0.0%) | 0 (0.0%) |
| hedged | 18 | 18 (100.0%) | 0 (0.0%) | 0 (0.0%) |
| aside | 32 | 32 (100.0%) | 0 (0.0%) | 0 (0.0%) |
| pardon | 25 | 25 (100.0%) | 0 (0.0%) | 0 (0.0%) |

## Clips on another reply

None.

What this does not cover: real phone audio (codec, echo, the resident's voice on Hachi's channel), transcription errors, and people who
talk over Hachi more than once in a turn. Synthetic voices also answer more cleanly than people do.
