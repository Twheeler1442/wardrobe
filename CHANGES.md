# Loadout changes and fitting-room review

## Proposed next release · AI virtual try-on

**The first demo should answer one question. Can I swap my white tee for a black one under the same denim jacket and still recognize myself, the jacket and both shirts?**

Start with one front-facing, full-length photo and two tops. Keep the existing instant preview for browsing. Add **Render realistic preview** for the outfit the user wants to inspect. Label the result as an AI preview. It cannot verify sizing, comfort or fabric stretch.

## In [PR #6](https://github.com/Twheeler1442/wardrobe/pull/6) · 2D layering

![White tee alone, under denim, utility, puffer and blazer layers, then under the original denim front](docs/layers.webp)

The old renderer clipped most of the shirt under a jacket. This branch keeps the chest visible, separates the outer panels and adjusts width along the torso. It adds mannequin arms, edge shading and separate controls for opening a layer and taking it off. Closing restores the original garment picture, so a jacket photographed open may still look open.

Chromium checks covered placement of 44 sample pieces and 35 fallback pictures, switching jacket states, tucking and shirt visibility. The photo test used simulated landmarks. Real-person photo quality, the full upload pipeline and WebKit still need verification.

## Visual review · What to fix first

| Look at | Current limitation | Next change |
| --- | --- | --- |
| Denim jacket front | Pulling apart a flat image can squeeze buttons and pockets. | Trace front seams and anchor pockets and buttons before deforming the panels. |
| Puffer cuffs | The sleeve angle comes from the product picture. A hand can miss its cuff. | Fit each sleeve along its shoulder, elbow and wrist. Keep hands in front where they overlap fabric. |
| Shirt and waistband | A fixed crop can leave a rectangular shirt tail. | Follow the waistband and preserve a natural hem when untucked. |
| Person photo | The original sleeves can protrude and hair can disappear under the collar. | Separate clothing, exposed skin, hands and hair. Restore foreground pixels after rendering. |
| Lighting | Edge shading follows the garment even when the scene is lit from the other side. | Estimate light from the photo and add contact shadows beneath lapels, cuffs and hems. |

## Proposed build order

1. **Pose and masks** — Extend [body.js](js/body.js) to retain elbow and wrist positions with confidence scores. The existing body outline cannot distinguish hands from fabric. Add part segmentation and a mask preview. If the pose is unclear, keep the instant preview available and explain how to retake the photo.
2. **Garment geometry** — In [figure.js](js/figure.js), map the original cutouts onto a torso mesh and two sleeve meshes. Anchor collar, armpits, waist, cuffs and hem. Keep the center shirt visible through open panels. Handle a vest without hiding the shirt sleeves. Use the existing renderer for saved photos missing the new landmarks.
3. **AI refinement** — Start with a local prototype. Give the model the posed garment, original cutout, editable clothing mask and layer order. Restrict refinement to fabric folds, edges and shadows. Composite protected face, hair, hands and background pixels back from the source. Compare logos and patterns against the closet image before accepting a render.
4. **Fitting-room controls** — In [fitting.js](js/fitting.js), add Original, Instant and AI preview views. Keep tuck and jacket state synchronized. Discard stale results if the user changes a piece mid-render. Support cancel, retry and deletion without changing closet originals or wear history.
5. **Device and privacy checks** — Measure latency, memory and model download size on a phone before choosing a runtime. Keep the existing local preview usable offline once assets are available. If remote rendering is considered, disclose files sent, provider, retention and cost before offering an explicit opt-in. Never upload automatically.

## Demo film · 45-second shot list

| Time | Screen action | What the reviewer should see |
| --- | --- | --- |
| 0–7 s | Select a white tee, jeans and denim jacket from the closet. | The actual closet photos beside the dressed mannequin. |
| 7–15 s | Open, close and reopen the jacket. | The same placket, pockets and cuffs with a visible tee when open. |
| 15–23 s | Switch to a full-length photo and render. | The original pose, face and room stay fixed. Show elapsed time if the wait is edited. |
| 23–31 s | Swap only the tee to black. | A clear change inside the opening while the denim stays consistent. |
| 31–39 s | Zoom in on the collar, wrist and waistband. | Hair, hands, seams, shadows and the tucked hem meet cleanly. |
| 39–45 s | Compare Original, Instant and AI preview. | Label each view and finish on the chosen outfit. |

## Release checks

- Extend [test/fitting.py](test/fitting.py) with open and closed fronts, vest sleeves, a three-layer outfit, tucked shirts, tilted shoulders and older saved photos.
- Repeat the white-to-black swap with a consented photo set across body shapes, skin tones, lighting, patterned shirts and crossed arms. Inspect for missing fingers, altered faces, invented logos, exposed old clothing and background changes. Record failures by case.
- Compare protected pixels before output encoding. Fail the render if protected regions change. Confirm the local path sends no photos over the network.
- Run phone-sized Chromium and WebKit tests. Cancel mid-render, switch outfits rapidly and simulate a model failure. The latest outfit must remain usable in Instant view.
- Record median and 95th-percentile render times, peak memory and failure rate per device. Publish measured results alongside the demo before enabling AI preview by default.
