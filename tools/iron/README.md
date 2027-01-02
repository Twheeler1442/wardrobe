# The iron

Trains the small model in `ml/iron.json` that finds creases in a photo of a garment.

```
git clone https://github.com/alexeygrigorev/clothing-dataset-small photos
pip install torch onnx onnxruntime numpy opencv-python
# u2netp.onnx: https://github.com/danielgatis/rembg/releases (v0.0.0)

python tools/iron/prep.py photos u2netp.onnx      # bases.npy and bank.npy, about 15 minutes
python tools/iron/train.py 80 iron.pt             # minutes of training, on a plain two-core machine
python tools/iron/export.py iron.pt ml/iron.json
```

There is no set of "same shirt, before and after ironing" photos to learn from, so it makes its own.

- **`synth.py`** draws wrinkles as a height map (long folds, crumpled facets, lines from being stored folded) and lights it from the side, which gives the light and dark a real crease would.
- **`paint.py`** draws what must survive: seams, plackets, buttons, pockets, collars, ribbing, prints, stripes, checks, dots and knits.
- **`data.py`** puts creases on real garments and on drawn ones. On drawn cloth the right answer is known exactly. On a real photo, which already has creases of its own, it only has to agree with itself: whatever it takes off the photo, it must take off the same plus the added creases from the creased copy.
- **`net.py`** is a U-Net that reads brightness and two color ratios, and answers with the shading to remove. Color ratios matter because a crease changes how bright cloth is but hardly changes its color, while a print changes both.
