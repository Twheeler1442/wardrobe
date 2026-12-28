# Loadout

**A digital closet that learns your style.** Add clothes by photo or video, get outfits scored for weather, occasion and taste, pack trips with fewer pieces, and see what your wardrobe is missing.

<img src="docs/demo.gif" alt="Swiping through three outfits, opening a jacket, answering a taste question, then the packing and gap screens" width="300" align="right">

**Why it is different**

- **Outfits come from code you can read and test**, not from asking a chatbot. Every score is broken down.
- **It learns you.** It asks which of two outfits you would wear and picks the questions that teach it the most.
- **It knows what is clean.** Dirty, packed and at-the-cleaners pieces are never suggested.
- **It does the math** on packing light and on whether that new jacket is worth buying.

Claude does the two jobs it is good at: reading photos and reading plain-English requests. Without Claude, the app still works.

[What it does](#what-it-does) · [Adding clothes](#adding-clothes) · [How it works](#how-it-works) · [Run it](#run-it) · [Your data](#your-data) · [Limits](#limits)

<br clear="right">

![Today, Taste, Pack and Gaps on a phone](docs/screens.webp)

## What it does

| Screen | What happens |
|---|---|
| **Today** | Scores every combination of clean clothes for the weather and occasion, then shows three looks: the best match, a different direction, and a wild card that tests your taste. Swap, hold or leave out any piece. Every score is broken down. |
| **Closet** | Add clothes by photo or by filming the rail, with a shooting guide built in. Each piece keeps its original photo beside a cleaned-up copy, plus size, fabric, care, what it goes with, wears, cost per wear and where it is. Wearing an outfit sends pieces to the wash when they are due. |
| **Taste** | Asks "which would you wear?", choosing the pair whose answer would teach it the most. Shows what it learned and how unsure it still is. |
| **Pack** | Searches for a small set of clothes that covers every plan and workout without wearing anything past its wash limit. |
| **Gaps** | Maps good outfits across 25 situations, tries on possible buys against everything you own, and answers "should I buy this?" |

## Adding clothes

![Add screen, video guide, checking a photo, and a finished piece with its original beside the cleaned copy](docs/adding.webp)

1. **Shoot it.** Take photos, pick several at once, or film the whole rail.
2. **Check it.** See the original beside the cleaned-up copy, fix the edges, retake, or skip. Nothing saves until you say so.
3. **Wear it.** Three tops, two bottoms and one pair of shoes are enough for the first outfits.

No photo? Pick a type and color and the app draws the piece for you.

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

**Photos.** You get two pictures of every piece: your original, and a cleaned copy. Cleanup runs in the browser with no model download. It clusters garment and background colors, smooths along real edges, cuts away neighbors, straightens the piece, evens out the light and corrects the color. Dark, blurry, cut-off and far-away shots are flagged with what to do about it.

**Video.** Film a rail and the app finds the moments where you stopped, keeps the sharpest frame of each, and merges repeats. In Claude, those stills are sent to find and tag each garment. The video itself never leaves the device. On a 13-second test clip with five pieces it kept exactly five frames.

## Run it

```
npm start        # then open http://localhost:8080
npm test         # 27 engine tests, no dependencies
```

It is plain HTML, CSS and JavaScript with no build step, so GitHub Pages can serve it as is: Settings, Pages, deploy from the main branch.

| | On GitHub Pages or locally | As a Claude artifact |
|---|---|---|
| Outfits, taste, packing, gaps | Yes | Yes |
| Photo and video tagging | You set type and color | Claude does it, you check the unsure ones |
| Reading care labels | Type them in | Claude |
| Requests like "dinner, no black" | Keyword reader | Claude |
| Forecast | Open-Meteo | Claude web search |
| Calendar | No | Google Calendar |
| Your closet is saved in | This browser | Your private Claude storage |

## Your data

- **Your closet is separate from the sample.** Nothing you add ends up in this repo.
- **On GitHub Pages or locally**, everything stays in your browser. Clearing site data deletes it. A forecast lookup sends the city and dates to Open-Meteo.
- **In Claude**, your closet is saved to your own private storage. Photos, stills from videos and typed requests go to Claude when you use those features. The video itself does not.

## Layout

```
js/engine.js    scoring, taste, packing, gaps. Pure functions, no DOM
js/cutout.js    photo cleanup and quality checks
js/video.js     picks sharp frames from a closet video
js/claude.js    everything that talks to Claude or a weather service
js/store.js     saving
js/art.js       garment pictures and tinting
js/views.js     markup        js/app.js   state and actions
js/demo.js      the sample wardrobe
tools/          garment renderer, taste seed, benchmark
test/           engine tests, run on every pull request
docs/           design notes and the pictures above
```

The reasoning behind the main choices is in [docs/design.md](docs/design.md).

The sample wardrobe is invented. Its pictures are drawn by `tools/render_garments.py`, and its "original photos" by `tools/render_shots.py`, so there are no real photos or brands in this repo.

## Limits

- Claude's photo, video and label reading has been tested with simulated replies and made-up photos, not yet with a real closet.
- Cleanup struggles when a garment is close in color to what is behind it. "Keep more", "Remove more" and the drawing option are there for that.
- Menswear basics only. No dresses, skirts or suits as a set.
- Style rules are one opinion, written down. Taste learning is what bends them toward you.
- Prices in the buy list are rough guesses.
