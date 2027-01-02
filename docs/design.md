# Loadout: design

**Why.** The closet reel that started this has a beautiful catalog and little behind it. The aim is a closet that knows what is clean, learns what you like, and does the math on packing and buying.

**Goals.** Useful with your own clothes from a phone. Explains every pick. Works with a sample wardrobe, so it can be shown publicly without anyone's real closet in it.

**Not in this version.** Virtual try-on (rivals already have it), shopping links, sharing, dresses and skirts.

## Approaches considered

| Approach | Trade-off | Decision |
|---|---|---|
| Ask a language model for outfits | Quick to build. Cannot explain itself, forgets, picks dirty clothes, costs a call every time | No |
| Scoring code picks, Claude reads photos and requests | More to build. Fast, testable, works offline, can count every combination | **Chosen** |
| Train a neural network on fashion data | Learns broad taste, not yours. Large download, hard to explain | No |

## Decisions

- **One engine file with no DOM**, so all of it is testable in Node.
- **Scores multiply.** An outfit that is perfect but wrong for 20°F should lose.
- **Taste is Bayesian** because the app needs to know how sure it is, both to choose the next question and to decide how much taste should count.
- **Each garment is its own saved record**, so editing one piece cannot damage the rest.
- **Two closets.** The sample is always there and never mixes with yours.
- **Every Claude feature has a fallback**, so the public version works without an account.
- **Photos and video come first.** Adding by hand is a small link at the bottom, for things you cannot shoot.
- **Clean up the real photo, do not redraw it.** An image generator makes prettier pictures, but it invents stitching, logos and color, costs money per photo, and needs an upload. This keeps the person's own garment, works offline and is free. The original is always kept, so a shot can be redone.
- **A small model, then plain image work.** Color clusters alone failed on wood floors, patterned blankets and dark rooms. U2-Net-p finds the garment in all of those; colors and edges then fix what it gets slightly wrong. It is 3 MB, against 44 MB for the full-size version, which was only a little better.
- **The closet is the front page.** It used to open on a finished outfit from sample clothes, which looked like someone else's app. Now it opens on your own clothes, or on one big upload button when there are none.
- **Ironing is a model, not a filter.** A blur strong enough to remove a crease also removes stripes, pockets and knit. Telling them apart needs something that has seen both, so a small network predicts only the shading of the creases and the app divides it out of the full-size photo. An image generator would iron harder, but it redraws the garment.
- **Keep the un-ironed cutout.** Switching between ironed, lightly and as it was is then instant, and a bad result is never the only one.
- **Photo and result go through the same moves** (turn, square, crop), so they line up and can be laid over each other for the slider.
- **The two color models check each other.** The outline model's mistakes used to become the floor's colors or the cloth's colors, and each round made them worse.
- **Saves look before they write.** Each one compares against what is stored and merges by piece, so a second tab or a failed read cannot wipe a closet.
- **Save first, ask later.** A found piece goes straight in the closet. Without a sure type it waits there, out of the outfits, until one tap names it. Nothing is lost by closing the page.
- **Picking an outfit makes it dirty** by default, since that is what most people mean. Coats, shoes, belts and hats count wears instead. One switch changes it to each piece's own wash count.
- **Laundry photos are matched by eye.** Claude gets the pile plus numbered contact sheets of the closet, not just names. Sure matches are applied at once and can be flipped; unsure ones wait for a tap.
- **Fold the person's own picture.** A set of stock diagrams would be quicker to make, but would not know that your sleeves are long or your hoodie is wide. Working the folds out from the picture handles any garment of a known type, and gives a real finished size.
- **Folding is kept apart from drawing.** `fold.js` has no canvas in it, so every method for every type is tested in Node.
- **The checklist is the packing order.** Two lists, one of what to bring and one of how to pack it, would mean ticking things twice.
- **The camera takes the picture, not the person.** A full-length photo of yourself needs someone else or a timer. The body finder is already on the phone, so it can say when to stop backing up.
- **Frames, not video, go to Claude.** Faster, cheaper and more private.
- **A figure, not a pile.** Outfits used to be loose pictures, each scaled to fill its own box. A real length for each kind of garment puts them in proportion. The mannequin and a photo of you are both reduced to the same few joints, so there is one way to dress either.
- **Your head on the figure comes first, your whole photo second.** The figure always works. A photo depends on how you stood.
- **Bend the cloth, do not stretch the picture.** The first fitting room resized each row of pixels, so opening a jacket squeezed its pockets. A mesh that knows where the sleeves and front edges are can slide the panels round the body instead.
- **A realistic preview without an image generator.** Image generators give freer results, but the good ones need an upload or a graphics card, and they invent: a logo turns to gibberish, a hand gains a finger. Here two small models only say what is where, and plain arithmetic does the rest. It fits on a phone, gives the same picture twice, and cannot make anything up. The price is that it will not drape a coat you photographed in a heap.
- **Two speeds.** The instant view answers every tap. The realistic one is asked for, can be cancelled, and is kept with the exact outfit it was made for.
- **Never switch to a server.** If a phone cannot make the preview, there is no preview. Should that ever change, it has to say who gets the photo, what is sent, what it costs and how long it is kept, before anyone agrees to it.
- **Turn down a bad picture rather than show it.** Protected pixels are compared with the photo before the picture is saved. A failure says what went wrong and leaves the instant view alone.
- **Your photo is kept apart from the closet.** It is not in backups, because a backup gets sent around.
- **Restoring adds, replacing asks.** The old way swapped the whole closet for the file with a few seconds to undo. Now nothing already here changes unless you say so twice, and the old closet waits a week.
- **A backup that is missing something says so.** It used to skip photos it could not read and call the file ready.
- **Two JPEGs where there is no WebP.** Safari hands back a PNG five times the size without a word. Color in one JPEG and the edge in another, in a single file, is close to WebP.
- **Look.** A flight jacket: sage shell, nickel zipper, orange lining. The zipper pull marks which of the three looks you are on.

## Next

1. Train the iron on real before-and-after pairs: shoot a few dozen shirts, iron them, shoot them again.
2. A morning view that reads the calendar and forecast on its own.
3. Dresses, skirts and suits.
