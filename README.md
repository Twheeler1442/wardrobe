# Loadout

**Your clothes, all in one place.** Upload a photo of anything you own. It gets cut out, the wrinkles get pressed out of the picture, and it hangs in your closet. Then the app builds outfits from it, tracks your laundry and packs your bag.

<a href="https://twheeler1442.github.io/wardrobe/"><img src="docs/open-app.png" alt="Open the app" width="280"></a>

Runs in the browser on a phone or computer. Nothing to install, no account. It opens on your own empty closet; a sample closet is one tap away if you want to look around first.

![Photos of wrinkled clothes on floors and carpets, each beside the clean, ironed picture the app made from it](docs/studio.webp)

<img src="docs/demo.gif" alt="Uploading three photos, sliding between the photo and the ironed picture, changing how crisp it looks, and the finished closet" width="280" align="right">

**Why it is different**

- **It irons the picture.** A small model trained for this app works out which light and dark is a crease and takes only that away. Stripes, logos, zips and the fade in your jeans stay. Slide between your photo and the result, and choose ironed, lightly ironed or as it was.
- **You see it on.** Outfits hang on a mannequin at estimated sizes, made from your own photos. Add one full-length photo and it is your head on the figure.
- **It is still your photo.** Nothing is redrawn or invented, and your original is always kept.
- **It all happens on your phone.** Cutting out and ironing need no upload, no account and no fee.
- **It saves itself.** Pick ten photos at once and ten pieces are in your closet, named and sorted. Fix anything later.
- **It knows what is dirty.** Pick an outfit and it goes in the hamper. The hamper sorts itself into loads.
- **It learns you.** Outfits are scored by code you can read, for the weather, the occasion and your taste.

Claude does the jobs it is good at: naming what is in a photo, matching a laundry pile and reading plain-English requests. Without Claude, the app still works.

[What it does](#what-it-does) · [Adding clothes](#adding-clothes) · [The fitting room](#the-fitting-room) · [Run it](#run-it) · [How it works](#how-it-works) · [Your data](#your-data) · [Limits](#limits)

<br clear="right">

![Your closet, a piece, an outfit on the mannequin, the fitting room and packing on a phone](docs/screens.webp)

## What it does

| Screen | What happens |
|---|---|
| **Closet** | The front page: everything you own, by type, searchable. Add by photo, several at once, or by filming the rail. Each piece has a before and after slider, a wrinkle control, size, fabric, care, what it goes with, wears, cost per wear and where it is. |
| **Outfits** | Scores every combination of clean clothes for the weather and occasion, then shows three looks on a figure: the best match, a different direction, and a wild card that tests your taste. Swap, hold or leave out any piece. Every score is broken down. |
| **Fitting room** | Dress the mannequin, or yourself, one piece at a time. It scores what you build. Open it from your closet, an outfit or any piece. |
| **Laundry** | Picking an outfit marks it dirty, with one tap to keep a piece out for another wear. A photo of a pile, basket or folded stack marks what is in it dirty or clean. The hamper is sorted into whites, darks, colors, gentle and dry cleaning, going by the care label first. Then it shows you how to fold what came out of the dryer. |
| **Taste** | Asks "which would you wear?", choosing the pair whose answer would teach it the most. Shows what it learned and how unsure it still is. |
| **Pack** | Searches for a small set of clothes that covers every plan and workout without wearing anything past its wash limit. Then it shows the bag, layer by layer: what goes in first, where, and whether to roll it or fold it. |
| **Gaps** | Maps good outfits across 25 situations, tries on possible buys against everything you own, and answers "should I buy this?" |

## Adding clothes

![The upload page, a finished piece with its before and after slider, the same piece with its wrinkles left in, and the closet](docs/adding.webp)

1. **Tap Upload photos** (or Take a photo). Choose as many as you like, one piece in each. A bed, a floor or a hanger on a door all work. Do not bother ironing first.
2. **Wait a few seconds each.** Background gone, creases pressed, color evened out, straightened. It is saved as soon as it is done. Anything it is unsure about is marked, and doubles are held back until you say so.
3. **Slide to compare.** Open any piece and drag across the picture. Under it, choose **Ironed**, **Lightly ironed** or **As it was**.
4. **Outline wrong?** *Keep more* and *Remove more* move it, *Turn* rotates it, *Replace photo* starts over.
5. **Wear it.** Three tops, two bottoms and one pair of shoes are enough for the first outfits.

Added clothes before the iron existed? Your closet offers to iron them all at once.

No photo? Pick a type and color and you get a realistic stand-in.

## The fitting room

![Six outfits on mannequins: denim jacket and jeans, tucked-in shirt and chinos, cable knit, gym clothes, blazer and trousers, puffer and beanie](docs/fitting.webp)

- **Change a piece** with the arrows, by swiping across the chest, legs or feet, or by tapping one in the rows below.
- **Open** or **Close** a jacket, blazer or cardigan over your shirt. Try **Coat off** to compare without the outer layer. These controls change the preview only.

![One tee alone, under four open layers and under a closed denim jacket](docs/layers.webp)

- **Tuck in** and **Coat off** do what they say. A button-down with smart trousers tucks itself in.
- **Dress me** brings the next good outfit for today's weather and occasion. **Wear this** records it and sends what needs washing to the hamper.
- **Me** asks for one full-length photo: facing the camera, head to shoes, arms a little away from your sides. Then choose *My head on the figure*, or *My whole photo* with the clothes laid over it.

**Nobody to take it?** Tap **Take one now**. Prop the phone up and step back. It tells you when it can see all of you, counts down and takes the picture by itself.

Your photo stays on this device. It is never uploaded, it is left out of backups, and *Delete my photo* removes it.

## Folding and packing

![A shirt being folded step by step, the finished fold, and a suitcase with shoes, rolls and folded shirts in layers](docs/folding.webp)

**Folding.** Open any piece and tap **How to fold it**, or tap **Show me how** in Laundry. Your own picture of the garment gets folded on screen, one step at a time, with the finished size in inches. There is a way for a drawer, a way for a bag, and a ranger roll for tees and joggers. Shoes, belts and caps get storage advice instead.

**Packing.** Under your trip, **Pack it in this order** draws the open bag one layer at a time with your clothes in it. Shoes and heavy rolls go by the wheels, light rolls fill the gaps, folded shirts lie on top, and the wash bag goes in last. The checklist is in the same order. Tap **See it on** beside any day to see that outfit on the figure.

## Run it

**Just use it:** [open the app](https://twheeler1442.github.io/wardrobe/).

**On an iPhone or iPad, put it on your Home Screen before you add clothes.** The Home Screen app and Safari keep separate closets, and Safari can clear its copy if you do not open the page for a while.

1. Open the link in Safari, tap **Share**, then **Add to Home Screen**.
2. Open Loadout from the Home Screen and add your clothes there.

Already added clothes in Safari? Tap **My closet**, **Save a backup**, then open the Home Screen app and choose **Restore from a backup**. On Android and computers the order does not matter.

**Run your own copy:**

```
git clone https://github.com/Twheeler1442/wardrobe.git
cd wardrobe
npm start        # then open http://localhost:8080
```

`npm start` only runs Python's built-in web server, so there is nothing to install. Opening `index.html` by double-clicking does not work: browsers block the models on `file://` pages.

**Test it:**

```
npm test                       # outfit engine, outline, backups. No dependencies
pip install playwright
python3 test/browser.py        # the real app: uploads, ironing, two tabs, no-model fallback
python3 test/safety.py         # backups, restores, and what an iPhone does differently
python3 test/fitting.py        # every garment hangs where it should, the fitting room, and Me
python3 test/folding.py        # folding, packing and the hands-free photo
```

The browser tests use Chrome. To run them in WebKit, the engine inside Safari: `playwright install webkit`, then put `BROWSER=webkit` in front. Every pull request runs all of them in both.

**Put it online:** there is no build step, so GitHub Pages serves it as is. Settings, Pages, Deploy from a branch, `main`, `/ (root)`.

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

**Folding.** A garment is measured from its picture: where the collar is, how wide the body is without its sleeves, how far the sleeves reach. It then becomes a stack of flat layers, and each fold picks up what is past a line and turns it over, the way paper works. If a sleeve would stick out, another fold brings it back. Knits and denim are rolled; linen, woven cotton and tailoring are folded once and laid on top.

**The bag.** Each piece gets a finished size from its type and volume. Shoes, then heavy rolls, then light ones are placed as near the wheels as they fit, one layer after another. What you need last goes in deepest.

**Gaps.** Counts every good outfit in 5 occasions by 5 temperatures, then recounts with each candidate added. Filling an empty situation is worth more than the thousandth outfit in a full one.

**Cutting it out.** Everything runs on the device; no photo is uploaded for this. U2-Net-p, a 3 MB outline model, looks at the whole photo and then again up close. Color clusters and edges then correct it in both directions: a cuff it lost track of is found again by its color, and floor showing between a sleeve and the body is taken out. A guided filter fits the outline to the real edge of the fabric.

**Ironing.** A 1 MB model made for this app looks at the cloth and answers one question: how much of the light and dark here is a crease? Only that is removed, as a change in brightness at low resolution, so the weave of the original stays. Where cloth is clearly creased, leftover fine lines are pressed a little harder. Anything with a sharp edge and its own color or brightness (a logo, a drawstring, a button) is left alone, and so are heather, tweed and worn denim. It tells a crease from a print the way you would: a crease changes how bright cloth is but not its color, and a print changes both. There is no public set of the same clothes before and after ironing, so it learned from wrinkles drawn as height maps, lit from the side and laid over 2,345 real garments and endless drawn ones. Quilted jackets, shoes, belts and hats are not ironed; knits and coats get a lighter hand. The training code is in [tools/iron](tools/iron).

**Finishing.** The light is evened out, the room's tint comes off when the background is neutral enough to show it, and the piece is straightened and laid on a soft shadow. Dark, blurry, cut-off and far-away shots are flagged with what to do about it.

**Knowing what it is.** In Claude, Claude names each piece. Everywhere else, a tiny network guesses from the outline, inner edges and color. Tested on photos it had not seen, out of 3,775: right first time 78% of the time, in its top three 94%, and right 96% of the time when it is sure enough to file the piece without asking.

**The figure.** Each garment is drawn at an estimated length (a T-shirt is 71 cm, jeans 103 cm) on a body 180 cm tall, so a shirt and a coat are the right size next to each other. It finds the cloth in the picture, finds the fork in a pair of trousers and swings each leg in until it hangs, and layers everything in the order you would put it on. The figure is only six points: shoulders, hips and ankles. A photo of you gives the same six, found on the device by the light version of MediaPipe Pose, so one piece of code dresses both. A photo with nobody in it, or someone sitting, is turned down with a reason.

**Video.** Film a rail and the app finds the moments where you stopped, keeps the sharpest frame of each, and merges repeats. In Claude, those stills are sent to find and tag each garment. The video itself never leaves the device. On a 13-second test clip with five pieces it kept exactly five frames.

## Your data

- **Your closet is separate from the sample.** Nothing you add ends up in this repo.
- **Every change saves itself**, and keeps retrying if the connection drops. Two open tabs merge their changes instead of overwriting each other.
- **A backup** is one file with every piece and photo in it. It is read back before it is offered to you, and if a photo could not be read it names the piece. The file is an ordinary zip, so you can rename it to `.zip` and look inside. Your closet reminds you after every 15 new pieces.
- **Restoring** compares the file with what is here. It adds only what is missing, unless you choose to replace everything, and then the old closet is kept for 7 days under **My closet**.
- **On GitHub Pages or locally**, everything stays in your browser. Clearing site data deletes it, so keep a backup file. Every site under the same address shares that storage, so on `yourname.github.io` your other projects' pages could read it too. If that matters to you, give this one its own domain. A forecast lookup sends the city and dates to Open-Meteo.
- **In Claude**, your closet is saved to your own private storage. Photos, laundry photos, stills from videos and typed requests go to Claude when you use those features. The video itself does not.

## Layout

```
js/engine.js       scoring, taste, laundry, packing, gaps. Pure functions, no DOM
js/studio.js       phone photo to studio shot, and the garment-type guess
js/lens.worker.js  runs the outline model and the iron in the background
js/cutout.js       outline clean-up, photo quality checks, and a fallback with no model
js/video.js        picks sharp frames from a closet video
js/fold.js         how each garment folds, and what goes where in the bag. Pure functions, no DOM
js/foldshow.js     draws the folding and the bag
js/guide.js        the folding and packing screens
js/camera.js       the hands-free photo of you
js/claude.js       everything that talks to Claude or a weather service
js/store.js        saving, and closets set aside
js/vault.js        backup files: writing, checking, reading, comparing
js/pictures.js     keeps cut-outs small, also where the browser cannot save WebP
js/safety.js       the backup, restore and Home Screen screens
js/art.js          garment pictures and tinting
js/figure.js       hangs garments on the mannequin or on you
js/body.js         finds your shoulders, hips and ankles in a photo
js/fitting.js      the fitting room, and the figures on other screens
js/views.js        markup        js/app.js   state and actions
js/demo.js         the sample wardrobe
ml/                the four models and the runner, with their licenses
tools/             trains the iron and the type guesser, makes the sample pictures, benchmark
test/              engine, outline, backup and browser tests, run on every pull request
docs/              design notes and the pictures above
```

The reasoning behind the main choices is in [docs/design.md](docs/design.md).

**Credits.** The sample clothes are real photos from the open [clothing dataset](https://github.com/alexeygrigorev/clothing-dataset) by Alexey Grigorev and contributors, put through this app's own studio. Names, prices and wear dates are made up. [img/SOURCES.json](img/SOURCES.json) lists which photo is which. The two belts are 3D renders. The outline model is [U2-Net-p](https://github.com/xuebinqin/U-2-Net) (Apache 2.0), run by [ONNX Runtime Web](https://github.com/microsoft/onnxruntime) (MIT). The body finder is [MediaPipe Pose, light](https://github.com/google-ai-edge/mediapipe) (Apache 2.0), converted to ONNX at half precision.

## Limits

- Studio shots have been tested on dozens of real phone photos from the open set, all fairly small. Claude's photo, laundry and label reading has only been tested with simulated replies so far.
- The outline slips when a garment nearly matches what is behind it, or when stripes make it look like two things. "Keep more", "Remove more" and Retake are there for that.
- Phones often save a photo taken from straight above on its side. Claude turns those upright; without Claude there is a Turn button.
- It irons the light and dark of a crease, not the shape of the cloth. Creases come out softer, not always gone, and deep folds, bunched hems and a tucked-under sleeve stay as they are. Laying a piece flat still helps.
- It was trained on drawn wrinkles. On very shiny or very busy fabric it can leave creases in, and a faint detail in the same color as the cloth, like white buttons on a white shirt, can soften. *Lightly ironed* or *As it was* brings it back.
- The first photo downloads about 17 MB of model. After that it is quick.
- The figure shows how pieces look together, not whether they fit. The preview reshapes flat photos around the shoulders, waist and hips. Opening a layer separates the two front panels. Closing it restores the original picture. Sleeves may miss your arms and your original clothes can show at the edges.
- *Me* has been tried on one stock photo of two people, not on a range of people, mirror selfies or very loose clothes.
- The app is tested in Safari's engine on every change, but not on a real iPhone.
- Menswear basics only. No dresses, skirts or suits as a set.
- Folding works from a flat picture, so it cannot show tucking one shoulder of a blazer inside the other. The words cover that part.
- Finished sizes and the bag layers are estimates from the type of garment. Your real pile will differ a little.
- Style rules are one opinion, written down. Taste learning is what bends them toward you.
- Prices in the buy list are rough guesses.
