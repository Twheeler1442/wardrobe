"""The model in ml/iron.json: 570,140 numbers."""
import torch, torch.nn as nn, torch.nn.functional as F
class Iron(nn.Module):
    """log-colour (3) + mask (1) in, log-shading to take away (1) out. Works at half size inside."""
    def __init__(s, C=(24, 36, 52, 72, 72)):
        super().__init__(); c = lambda a, b, k=1: nn.Conv2d(a, b, 3, k, 1)
        s.inp = nn.Conv2d(4, C[0], 4, 2, 1); s.e = nn.ModuleList([c(C[0], C[0])] + [c(C[i], C[i]) for i in range(1, 5)]); s.down = nn.ModuleList([c(C[i], C[i + 1], 2) for i in range(4)]); s.mid = c(C[4], C[4]); s.up = nn.ModuleList([c(C[i + 1] + C[i], C[i]) for i in range(4)]); s.u2 = nn.ModuleList([c(C[i], C[i]) for i in range(4)]); s.out = nn.Conv2d(C[0], 4, 3, 1, 1); nn.init.zeros_(s.out.weight); nn.init.zeros_(s.out.bias)
    def forward(s, x):
        r = F.relu; m = x[:, 3:]; h = r(s.inp(x)); S = []
        for i in range(5):
            h = r(h + s.e[i](h))
            if i < 4: S.append(h); h = r(s.down[i](h))
        h = r(h + s.mid(h))
        for i in (3, 2, 1, 0): h = F.interpolate(h, scale_factor=2, mode='nearest'); h = r(s.up[i](torch.cat([h, S[i]], 1))); h = r(h + s.u2[i](h))
        return F.pixel_shuffle(s.out(h), 2) * m
