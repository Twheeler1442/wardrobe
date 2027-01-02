"""python train.py MINUTES OUT.pt [START.pt]"""
import sys, time, torch, numpy as np
from net import Iron; from data import D
mins, out, init = float(sys.argv[1]), sys.argv[2], sys.argv[3] if len(sys.argv) > 3 else None
torch.manual_seed(1); torch.set_num_threads(2); net = Iron().to(memory_format=torch.channels_last); print('params', sum(p.numel() for p in net.parameters()), flush=True)
if init: net.load_state_dict(torch.load(init))
lr = 2e-3 if not init else 8e-4; opt = torch.optim.AdamW(net.parameters(), lr, weight_decay=1e-3); ema = {k: v.clone() for k, v in net.state_dict().items()}
dl = torch.utils.data.DataLoader(D(10 ** 7, real=.5, seed=int(time.time())), 6, num_workers=2, prefetch_factor=4); t0 = time.time(); log = []
gx = lambda a: a[..., 1:] - a[..., :-1]; gy = lambda a: a[..., 1:, :] - a[..., :-1, :]
for k, (x1, x0, w, real) in enumerate(dl):
    u = (time.time() - t0) / 60 / mins
    if u > 1: break
    for g in opt.param_groups: g['lr'] = lr * min(1, (k + 1) / 100) * (.5 + .5 * np.cos(np.pi * u) + .01)
    x1, x0 = x1.to(memory_format=torch.channels_last), x0.to(memory_format=torch.channels_last); m = x1[:, 3:]; r = real.view(-1, 1, 1, 1); i = real > .5
    p1 = net(x1) * .5; p0 = torch.zeros_like(p1)
    if i.any(): p0 = p0.index_put((i.nonzero()[:, 0],), net(x0[i]) * .5)
    # drawn cloth: give back exactly the creases. Real photos: the added creases must come off on top of whatever it takes off already.
    e = (p1 - p0 - w) * m; area = m.sum((1, 2, 3)).clamp(min=1); L = e.abs().sum((1, 2, 3)) / area + 1.5 * (gx(e).abs().sum((1, 2, 3)) + gy(e).abs().sum((1, 2, 3))) / area; loss = L.mean()
    # real cloth, once ironed, should be smooth wherever the colour does not change
    if i.any():
        y = x0[i, :1] * .5 - p0[i]; c = x0[i, 1:3]; mm = m[i]; q = lambda g: (torch.exp(-6 * g(c).abs().sum(1, keepdim=True)) * (g(y).abs().clamp(max=.05) * (g(mm) == 0))).sum() / mm.sum(); tv = q(gx) + q(gy); loss = loss + .12 * tv
    opt.zero_grad(); loss.backward(); torch.nn.utils.clip_grad_norm_(net.parameters(), 1.); opt.step()
    d = min(.995, (k + 1) / (k + 10))
    with torch.no_grad():
        for n, v in net.state_dict().items(): ema[n].mul_(d).add_(v, alpha=1 - d)
    log.append((loss.item(), (w.abs() * m).sum().item() / m.sum().item()))
    if k % 100 == 99: a = np.mean(log[-100:], 0); print(k + 1, round((time.time() - t0) / 60, 1), 'loss %.4f base %.4f' % tuple(a), flush=True)
    if k % 500 == 499: torch.save(ema, out)
torch.save(ema, out); print('saved', k, flush=True)
