# F02 repairs per answer on synthetic demo calls (seed 2026)

People: syn-s1, syn-c1, syn-c2. Calls skipped as not listened to yet: 0.
Repairs heard: 233; quote in exactly one reply: 160, in several: 4, in none: 69.

## Where the model placed each repair, against the reply its quote is in

| Within | Repairs |
|---|---:|
| 0 ms of the reply | 97 (60.6%) |
| 500 ms of the reply | 104 (65.0%) |
| 1000 ms of the reply | 107 (66.9%) |
| 2000 ms of the reply | 118 (73.8%) |
| 5000 ms of the reply | 126 (78.8%) |

So a repair goes to an answer only when the words around it are also in that answer as transcribed.

## Repairs given to each answer

Answers: 80. Of the 27 repairs whose quote is only in the answer, the clip got 74.1%.
Repairs a clip got that were said in another reply: 1 of 25.

| Person | Mean per answer, first 28 days | Mean per answer, last 5 calls |
|---|---:|---:|
| syn-s1 (none) | 0.06 | 0.00 |
| syn-c1 (slower_repairs) | 0.05 | 1.11 |
| syn-c2 (repairs) | 0.11 | 1.38 |

What this does not cover: real phone audio and real transcripts. Synthetic voices restart where the script says, and the live
transcript here is the script without its hesitations, which a real one only approximates.
