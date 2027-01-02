"""python export.py IN.pt OUT.json   the model the browser loads, at half size"""
import sys, json, base64, numpy as np, torch, onnx
from onnx import numpy_helper as nh, helper as oh, TensorProto as T; from net import Iron
net = Iron(); net.load_state_dict(torch.load(sys.argv[1])); net.eval(); x = torch.randn(1, 4, 320, 256)
torch.onnx.export(net, x, 'iron.onnx', opset_version=17, input_names=['x'], output_names=['s'], dynamic_axes={'x': {2: 'h', 3: 'w'}, 's': {2: 'h', 3: 'w'}}, dynamo=False)
m = onnx.load('iron.onnx'); G = m.graph; keep, nodes = [], []
for t in G.initializer:                                   # half the download: store weights as 16-bit, widen on load
    a = nh.to_array(t)
    if a.dtype == np.float32 and a.size > 8: keep.append(nh.from_array(a.astype(np.float16), t.name + '_h')); nodes.append(oh.make_node('Cast', [t.name + '_h'], [t.name], to=T.FLOAT))
    else: keep.append(t)
del G.initializer[:]; G.initializer.extend(keep); old = list(G.node); del G.node[:]; G.node.extend(nodes + old); onnx.checker.check_model(m); b = m.SerializeToString(); json.dump({'onnx': base64.b64encode(b).decode()}, open(sys.argv[2], 'w')); print(len(b) // 1024, 'KB')
import onnxruntime as ort; s = ort.InferenceSession(b); x = torch.randn(1, 4, 416, 352); x[:, 3] = 1; print('largest difference', np.abs(s.run(None, {'x': x.numpy()})[0] - net(x).detach().numpy()).max())
