# Loadout

**A digital closet that learns your style.** Snap your clothes and get realistic studio shots, outfits scored for the weather and your taste, laundry that tracks itself, and packing that does the math.

<a href="https://twheeler1442.github.io/wardrobe/"><img src="docs/open-app.png" alt="Open the app" width="280"></a>

Runs in the browser on a phone or computer. Nothing to install, no account. It opens on a sample closet so you can try everything first.

![Phone photos of a jacket, shirts, jeans and sneakers, each beside the clean studio shot the app made from it](docs/studio.webp)

<img src="docs/demo.gif" alt="Swiping outfits, picking one, seeing it go in the hamper, sorting laundry, then a jacket, a taste question, packing and gaps" width="280" align="right">

**Why it is different**

- **Your photo becomes a studio shot, on your phone.** A small model cuts the garment out, then the app evens the light, presses soft wrinkles, squares it up and sets it on white. It is still your photo: every thread and logo is real.
- **It saves itself.** Take the picture and the piece is in your closet, named and sorted. Fix anything later.
- **It knows what is dirty.** Pick an outfit and it goes in the hamper. Or photograph the pile and the pieces in it get marked. The hamper sorts itself into loads.
- **Outfits come from code you can read and test**, not from asking a chatbot. Every score is broken down.
- **It learns you.** It asks which of two outfits you would wear and picks the questions that teach it the most.

Claude does the jobs it is good at: naming what is in a photo, matching a laundry pile and reading plain-English requests. Without Claude, the app still works.

[What it does](#what-it-does) · [Adding clothes](#adding-clothes) · [How it works](#how-it-works) · [Run it](#run-it) · [Your data](#your-data) · [Limits](#limits)

<br clear="right">

![Today, Laundry, a jacket, Taste and Pack on a phone](docs/screens.webp)

## What it does

| Screen | What happens |
|---|---|
| **Today** | Scores every combination of clean clothes for the weather and occasion, then shows three looks: the best match, a different direction, and a wild card that tests your taste. Swap, hold or leave out any piece. Every score is broken down. |
| **Closet** | Add clothes by photo or by filming the rail, with a shooting guide built in. Each piece keeps its original beside the studio shot, plus size, fabric, care, what it goes with, wears, cost per wear and where it is. |
| **Laundry** | Picking an outfit marks it dirty, with one tap to keep a piece out for another wear. A photo of a pile, basket or folded stack marks what is in it dirty or clean. The hamper is sorted into whites, darks, colors, gentle and dry cleaning, going by the care label first. |
| **Taste** | Asks "which would you wear?", choosing the pair whose answer would teach it the most. Shows what it learned and how unsure it still is. |
| **Pack** | Searches for a small set of clothes that covers every plan and workout without wearing anything past its wash limit. |
| **Gaps** | Maps good outfits across 25 situations, tries on possible buys against everything you own, and answers "should I buy this?" |

## Adding clothes

![Add screen, video guide, a photo that saved itself beside its studio shot, and an outfit going in the hamper](docs/adding.webp)

1. **Shoot it.** Take photos, pick several at once, or film the whole rail.
2. **It saves itself.** Each piece gets a studio shot, a name and a type, and goes straight in. Anything it is unsure about is marked, and doubles are held back until you say so.
3. **Wear it.** Three tops, two bottoms and one pair of shoes are enough for the first outfits.

No photo? Pick a type and color and you get a realistic stand-in.

## How it works

**Scoring.** Five parts multiplied together: weather (insulation in clo against the day's low and high, plus rain), dress code, style (color harmony in OKLCH, contrast, pattern limits, near-miss darks), taste, and rotation. A bad score on one part cannot be hidden by the others.

**Taste.** Bayesian logistic regression on pairwise choices over 14 readable features, with a full-covariance online update. Pairs are picked by expected information gain (BALD). Taste starts at 8% of the score and earns more weight as certainty grows.

A simulated person with hidden preferences and noisy answers, 8 runs, scored on 800 unseen pairs (`npm run benchmark`):

| Picks | Smart pairs | Random pairs |
|---|---|---|
| 5 | 82% | 77% |
| 10 | 87% | 84% |
| 20 | 92% | 85% |
| 40 | 94% | 92% |

These are simulated people. Real taste is messier.

**Packing.** Beam search over a shortlist of good looks per plan, minimizing liters. On a five-day test trip with two workouts it packs 19 pieces and 30 liters, against 24 pieces and 47 liters for taking the top look for each plan.

**Gaps.** Counts every good outfit in 5 occasions by 5 temperatures, then recounts with each candidate added. Filling an empty situation is worth more than the thousandth outfit in a full one.

**Studio shots.** Everything runs on the device; no photo is uploaded for this. U2-Net-p, a 3 MB outline model, looks at the whole photo and then again up close. Color clusters and edges tidy its answer, and a guided filter fits the outline to the real edge of the fabric. Then the light is evened out, soft wrinkles are pressed (the weave is left alone), the room's tint and the background's color fringe come off, and the piece is straightened and squared up. Takes about 4 seconds a photo on a slow two-core machine. Dark, blurry, cut-off and far-away shots are flagged with what to do about it.

**Knowing what it is.** In Claude, Claude names each piece. Everywhere else, a tiny network guesses from the outline, inner edges and color. Tested on photos it had not seen, out of 3,775: right first time 78% of the time, in its top three 94%, and right 96% of the time when it is sure enough to file the piece without asking.

**Video.** Film a rail and the app finds the moments where you stopped, keeps the sharpest frame of each, and merges repeats. In Claude, those stills are sent to find and tag each garment. The video itself never leaves the device. On a 13-second test clip with five pieces it kept exactly five frames.

## Run it

```
npm start        # then open http://localhost:8080
npm test         # 32 engine tests, no dependencies
```

It is plain HTML, CSS and JavaScript with no build step, so GitHub Pages can serve it as is: Settings, Pages, deploy from the main branch.

| | On GitHub Pages or locally | As a Claude artifact |
|---|---|---|
| Outfits, taste, packing, gaps | Yes | Yes |
| Studio shots | Yes | Yes |
| Naming pieces | A guess, one tap to fix | Claude does it, you check the unsure ones |
| Laundry photo | Tap the pieces, closest colors first | Claude matches the pile to your closet |
| Reading care labels | Type them in | Claude |
| Requests like "dinner, no black" | Keyword reader | Claude |
| Forecast | Open-Meteo | Claude web search |
| Calendar | No | Google Calendar |
| Your closet is saved in | This browser | Your private Claude storage |

## Your data

- **Your closet is separate from the sample.** Nothing you add ends up in this repo.
- **Every change saves itself**, and keeps retrying if the connection drops. You can also save the whole closet, photos included, to one backup file and restore it anywhere.
- **On GitHub Pages or locally**, everything stays in your browser. Clearing site data deletes it, so keep a backup file. A forecast lookup sends the city and dates to Open-Meteo.
- **In Claude**, your closet is saved to your own private storage. Photos, laundry photos, stills from videos and typed requests go to Claude when you use those features. The video itself does not.

## Layout

```
js/engine.js       scoring, taste, laundry, packing, gaps. Pure functions, no DOM
js/studio.js       phone photo to studio shot, and the garment-type guess
js/lens.worker.js  runs the outline model in the background
js/cutout.js       outline clean-up, photo quality checks, and a fallback with no model
js/video.js        picks sharp frames from a closet video
js/claude.js       everything that talks to Claude or a weather service
js/store.js        saving, backup and restore
js/art.js          garment pictures and tinting
js/views.js        markup        js/app.js   state and actions
js/demo.js         the sample wardrobe
ml/                the two models and the runner, with their licenses
tools/             trains the type guesser, renders the belts, taste seed, benchmark
test/              engine tests, run on every pull request
docs/              design notes and the pictures above
```

The reasoning behind the main choices is in [docs/design.md](docs/design.md).

**Credits.** The sample clothes are real photos from the open [clothing dataset](https://github.com/alexeygrigorev/clothing-dataset) by Alexey Grigorev and contributors, put through this app's own studio. Names, prices and wear dates are made up. [img/SOURCES.json](img/SOURCES.json) lists which photo is which. The two belts are 3D renders. The outline model is [U2-Net-p](https://github.com/xuebinqin/U-2-Net) (Apache 2.0), run by [ONNX Runtime Web](https://github.com/microsoft/onnxruntime) (MIT).

## Limits

- Studio shots have been tested on dozens of real phone photos from the open set, all fairly small. Claude's photo, laundry and label reading has only been tested with simulated replies so far.
- The outline slips when a garment nearly matches what is behind it, or when stripes make it look like two things. "Keep more", "Remove more" and Retake are there for that.
- Phones often save a photo taken from straight above on its side. Claude turns those upright; without Claude there is a Turn button.
- It cleans up a photo; it does not refold it. A sleeve that is tucked under stays tucked under.
- The first photo downloads about 15 MB of model. After that it is quick.
- Menswear basics only. No dresses, skirts or suits as a set.
- Style rules are one opinion, written down. Taste learning is what bends them toward you.
- Prices in the buy list are rough guesses.
