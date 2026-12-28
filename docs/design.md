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
- **Keep the original.** Cleanup can be wrong, so it never replaces the real photo and can be redone from it.
- **Frames, not video, go to Claude.** Faster, cheaper and more private.
- **Look.** A flight jacket: sage shell, nickel zipper, orange lining. The zipper pull marks which of the three looks you are on.

## Next

1. Flat-lay redraws of real photos through an image model, as a third picture beside the original and the cleaned copy.
2. A morning view that reads the calendar and forecast on its own.
3. Dresses, skirts and suits.
