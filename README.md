# Loadout

A digital closet that scores every outfit you own, learns your taste, packs for trips, and tells you what is missing.

![Today, Taste, Pack and Gaps on a phone](docs/screens.webp)

Most closet apps ask a language model to pick your clothes. Here the picking is done by code you can read and test. Claude is used for the two jobs it is good at: reading photos and reading plain-English requests.

## What it does

| Screen | What happens |
|---|---|
| **Today** | Scores every combination of clean clothes for the weather and occasion, then shows three looks: the best match, a different direction, and a wild card that tests your taste. Swap, hold or leave out any piece. Every score is broken down. |
| **Closet** | Tracks wears, cost per wear, and where each piece is: ready, in the wash, at the cleaners, or packed. Wearing an outfit sends pieces to the wash when they are due. |
| **Taste** | Asks "which would you wear?", choosing the pair whose answer would teach it the most. Shows what it learned and how unsure it still is. |
| **Pack** | Finds the smallest set of clothes that covers every plan and workout without wearing anything past its wash limit. |
| **Gaps** | Maps good outfits across 25 situations, tries on possible buys against everything you own, and answers "should I buy this?" |

## How it works

**Scoring.** Five parts multiplied together: weather (insulation in clo against the day's low and high, plus rain), dress code, style (color harmony in OKLCH, contrast, pattern limits, near-miss darks), taste, and rotation. A bad score on one part cannot be hidden by the others.

**Taste.** Bayesian logistic regression on pairwise choices over 14 readable features, with a full-covariance online update. Pairs are picked by expected information gain (BALD). Taste starts at 8% of the score and earns more weight as certainty grows.

A simulated person with hidden preferences and noisy answers, 8 runs, scored on 800 unseen pairs (`npm run benchmark`):

| Picks | Smart pairs | Random pairs |
|---|---|---|
| 5 | 80% | 71% |
| 10 | 89% | 80% |
| 20 | 90% | 86% |
| 40 | 93% | 89% |

These are simulated people. Real taste is messier.

**Packing.** Beam search over a shortlist of good looks per plan, minimizing liters. On a five-day test trip with two workouts it packs 18 pieces and 28 liters, against 23 pieces and 42 liters for taking the top look for each plan.

**Gaps.** Counts every good outfit in 5 occasions by 5 temperatures, then recounts with each candidate added. Filling an empty situation is worth more than the thousandth outfit in a full one.

**Photos.** Backgrounds are removed in the browser with color clustering and edge-aware smoothing. No model download. It works on a plain bed, floor or door and gets ragged on cluttered backgrounds, where "Clean drawing" is the better choice.

## Run it

```
npm start        # then open http://localhost:8080
npm test         # 23 engine tests, no dependencies
```

It is plain HTML, CSS and JavaScript with no build step, so GitHub Pages can serve it as is: Settings, Pages, deploy from the main branch.

| | On GitHub Pages or locally | As a Claude artifact |
|---|---|---|
| Outfits, taste, packing, gaps | Yes | Yes |
| Photo tagging | You set type and color | Claude does it, you check the unsure ones |
| Requests like "dinner, no black" | Keyword reader | Claude |
| Forecast | Open-Meteo | Claude web search |
| Calendar | No | Google Calendar |
| Your closet is saved in | This browser | Your private Claude storage |

## Layout

```
js/engine.js    scoring, taste, packing, gaps. Pure functions, no DOM
js/cutout.js    background removal
js/claude.js    everything that talks to Claude or a weather service
js/store.js     saving
js/art.js       garment pictures and tinting
js/views.js     markup        js/app.js   state and actions
js/demo.js      the sample wardrobe
tools/          garment renderer, taste seed, benchmark
test/           engine tests
```

The sample wardrobe is invented. Its pictures are drawn by `tools/render_garments.py`, so there are no photos or brands in this repo.

## Limits

- Menswear basics only. No dresses, skirts or suits as a set.
- Style rules are one opinion, written down. Taste learning is what bends them toward you.
- Prices in the buy list are rough guesses.
