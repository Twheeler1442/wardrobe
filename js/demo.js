/* Sample wardrobe. Invented pieces, rendered by tools/render_garments.py. "ago" is days since last worn. */
const DEMO_ITEMS = [
 {"id":"tee-white","name":"White heavy tee","type":"tee","color":"#f2f1ec","price":28,"wears":31,"ago":5},
 {"id":"tee-black","name":"Black boxy tee","type":"tee","color":"#1b1c1e","price":32,"wears":44,"ago":2},
 {"id":"tee-grey","name":"Heather grey tee","type":"tee","color":"#9b9ea2","pattern":"heather","price":24,"wears":27,"ago":9},
 {"id":"tee-olive","name":"Olive pocket tee","type":"tee","color":"#5f6547","price":30,"wears":14,"ago":16},
 {"id":"tee-train","name":"Slate training tee","type":"tee","color":"#48586a","price":35,"wears":38,"ago":3,"f":1.3},
 {"id":"tank-grey","name":"Grey gym tank","type":"tank","color":"#8d9196","price":22,"wears":29,"ago":6},
 {"id":"ls-stripe","name":"Navy striped long-sleeve","type":"longsleeve","color":"#f0eee6","color2":"#22304c","pattern":"stripe","price":48,"wears":9,"ago":24,"art":{"trim":"#22304c"}},
 {"id":"hen-oat","name":"Oat henley","type":"henley","color":"#d9ccb0","price":45,"wears":17,"ago":11},
 {"id":"hen-moss","name":"Moss henley","type":"henley","color":"#4f5a3f","price":45,"wears":12,"ago":8},
 {"id":"polo-green","name":"Forest polo","type":"polo","color":"#23413a","price":58,"wears":8,"ago":40},
 {"id":"ox-white","name":"White oxford","type":"oxford","color":"#f3f3f0","price":78,"wears":19,"ago":12},
 {"id":"ox-blue","name":"Blue oxford","type":"oxford","color":"#b4cbe6","price":78,"wears":22,"ago":7},
 {"id":"ox-chambray","name":"Chambray shirt","type":"oxford","color":"#6f8db0","price":68,"wears":11,"ago":19,"f":2.9},
 {"id":"fl-red","name":"Red plaid flannel","type":"flannel","color":"#a8322c","color2":"#f0e6d2","pattern":"plaid","price":62,"wears":13,"ago":14},
 {"id":"fl-green","name":"Green plaid flannel","type":"flannel","color":"#3f5e45","color2":"#d8c48c","pattern":"plaid","price":62,"wears":6,"ago":33},
 {"id":"sw-burg","name":"Burgundy merino crew","type":"sweater","color":"#6b1f2e","price":95,"wears":15,"ago":10},
 {"id":"sw-char","name":"Charcoal lambswool","type":"sweater","color":"#44474c","price":110,"wears":18,"ago":6},
 {"id":"sw-cream","name":"Cream cable knit","type":"sweater","color":"#e8dfca","price":120,"wears":5,"ago":28},
 {"id":"qz-navy","name":"Navy quarter zip","type":"quarterzip","color":"#232f4a","price":88,"wears":21,"ago":4,"art":{"mat":"knit"}},
 {"id":"hd-grey","name":"Grey hoodie","type":"hoodie","color":"#8f9296","pattern":"heather","price":65,"wears":40,"ago":3},
 {"id":"hd-black","name":"Black hoodie","type":"hoodie","color":"#1f2022","price":65,"wears":26,"ago":7},
 {"id":"jk-denim","name":"Washed denim jacket","type":"denimjacket","color":"#48688f","price":98,"wears":12,"ago":21},
 {"id":"jk-bomber","name":"Sage bomber","type":"bomber","color":"#5c664f","price":140,"wears":24,"ago":5},
 {"id":"jk-field","name":"Waxed field jacket","type":"fieldjacket","color":"#6b5a34","price":210,"wears":16,"ago":13,"art":{"trim":"#4a3420","trimmat":"corduroy"}},
 {"id":"jk-puffer","name":"Navy down puffer","type":"puffer","color":"#1f2b42","price":180,"wears":19,"ago":9},
 {"id":"jk-parka","name":"Storm parka","type":"parka","color":"#33403a","price":290,"wears":7,"ago":31,"art":{"trim":"#8a7657"}},
 {"id":"jk-shell","name":"Orange rain shell","type":"shell","color":"#d9541f","price":150,"wears":8,"ago":26},
 {"id":"jk-blazer","name":"Navy blazer","type":"blazer","color":"#26314d","price":260,"wears":6,"ago":45},
 {"id":"jn-indigo","name":"Indigo jeans","type":"jeans","color":"#2c3d5c","price":98,"wears":52,"ago":3},
 {"id":"jn-black","name":"Black jeans","type":"jeans","color":"#222326","price":98,"wears":37,"ago":5},
 {"id":"ch-khaki","name":"Khaki chinos","type":"chinos","color":"#c2a57e","price":72,"wears":20,"ago":7},
 {"id":"ch-olive","name":"Olive chinos","type":"chinos","color":"#565b40","price":72,"wears":14,"ago":12},
 {"id":"tr-char","name":"Charcoal wool trousers","type":"trousers","color":"#4b4e53","price":130,"wears":9,"ago":20},
 {"id":"jg-black","name":"Black joggers","type":"joggers","color":"#242528","price":60,"wears":33,"ago":2},
 {"id":"sh-stone","name":"Stone shorts","type":"shorts","color":"#cbc0a8","price":48,"wears":11,"ago":95},
 {"id":"sh-navy","name":"Navy shorts","type":"shorts","color":"#2a3550","price":48,"wears":13,"ago":102},
 {"id":"gs-black","name":"Black gym shorts","type":"gymshorts","color":"#26282c","price":34,"wears":46,"ago":3},
 {"id":"sn-white","name":"White leather sneakers","type":"sneaker","color":"#f1efe9","price":120,"wears":61,"ago":2},
 {"id":"rn-blue","name":"Blue running shoes","type":"runner","color":"#3a5f9a","price":140,"wears":70,"ago":3,"art":{"trim":"#e4682e"}},
 {"id":"bt-chelsea","name":"Brown Chelsea boots","type":"chelsea","color":"#5a3622","price":220,"wears":34,"ago":4},
 {"id":"bt-work","name":"Tan work boots","type":"workboot","color":"#a06b3a","price":230,"wears":25,"ago":8},
 {"id":"sh-derby","name":"Black dress shoes","type":"derby","color":"#1d1b1b","price":190,"wears":7,"ago":45},
 {"id":"be-brown","name":"Brown belt","type":"belt","color":"#5b3823","price":45,"wears":60,"ago":3},
 {"id":"be-black","name":"Black belt","type":"belt","color":"#1f1e1f","price":45,"wears":25,"ago":12},
 {"id":"ha-cap","name":"Navy cap","type":"cap","color":"#2b3546","price":28,"wears":22,"ago":6},
 {"id":"ha-beanie","name":"Rust beanie","type":"beanie","color":"#b5602b","price":25,"wears":10,"ago":9}
];
/* Pieces the gap finder tries on against your closet. Prices are ballpark. */
const CATALOG = [
 ["overcoat","Camel overcoat","#b08a5c",280],["overcoat","Charcoal overcoat","#3d4046",280],["blazer","Grey blazer","#777b81",220],["loafer","Brown loafers","#53301f",160],["derby","Brown dress shoes","#5b3823",190],
 ["chelsea","Black Chelsea boots","#1e1d1e",210],["sneaker","Grey suede sneakers","#8b8b88",110],["trousers","Navy dress pants","#262f47",120],["trousers","Stone dress pants","#bdb3a0",120],["chinos","Navy chinos","#28324b",70],["chinos","Stone chinos","#cfc4ac",70],
 ["sweater","Forest green sweater","#2f4a3a",90],["cardigan","Oat cardigan","#cdbf9f",95],["quarterzip","Grey quarter zip","#8d9095",85],["polo","Navy knit polo","#26324d",60],["oxford","Pink oxford","#e5bfc2",75],["tee","Another black tee","#1c1c1e",30],
 ["vest","Olive puffer vest","#5a6046",110],["puffer","Black puffer","#1e1f22",170],["jeans","Light wash jeans","#7f9cbd",90],["shorts","Olive shorts","#5f6547",45],["henley","Navy henley","#28334c",45]
].map((a, i) => ({ id: 'cat' + i, type: a[0], name: a[1], color: a[2], price: a[3] }));
/* taste seed, written by tools/seed_taste.js */
const DEMO_TASTE = {"mu":[0.3589,0.097,-0.2337,0.6974,-0.2048,-0.1249,-0.5688,0.081,0.4008,0.3244,-0.2745,1.2147,0.2154,0.7189],"S":[1.1066,0.1241,-0.1498,0.089,-0.0876,-0.3189,0.1051,-0.0756,-0.0528,0.0261,0.053,-0.3019,-0.1675,0.1845,0.1241,1.1413,-0.0125,-0.0002,-0.1031,-0.055,0.035,-0.0138,0.1399,0.1645,-0.0156,0.0059,0.1476,-0.1054,-0.1498,-0.0125,0.5693,0.0395,0.109,0.0028,-0.0776,-0.0169,-0.027,0.1358,0.0796,-0.049,0.1476,-0.1602,0.089,-0.0002,0.0395,1.14,0.0982,0.2997,-0.0549,0.1456,0.0001,0.0253,0.1137,-0.2761,-0.1104,-0.0886,-0.0876,-0.1031,0.109,0.0982,1.4185,-0.2054,-0.0129,-0.1273,0.0028,0.1424,0.0405,0.0776,0.0047,0.0132,-0.3189,-0.055,0.0028,0.2997,-0.2054,1.0906,0.124,-0.0592,-0.086,0.0729,-0.1091,-0.0453,-0.0316,0.047,0.1051,0.035,-0.0776,-0.0549,-0.0129,0.124,0.375,-0.0341,0.0151,0.1266,-0.0213,-0.0613,0.0607,0.0443,-0.0756,-0.0138,-0.0169,0.1456,-0.1273,-0.0592,-0.0341,0.6069,0.0054,0.1059,0.1734,-0.0974,0.0086,-0.1859,-0.0528,0.1399,-0.027,0.0001,0.0028,-0.086,0.0151,0.0054,1.2288,0.0849,-0.08,0.0563,-0.0771,-0.3305,0.0261,0.1645,0.1358,0.0253,0.1424,0.0729,0.1266,0.1059,0.0849,0.8151,-0.0356,-0.1711,0.0603,-0.1093,0.053,-0.0156,0.0796,0.1137,0.0405,-0.1091,-0.0213,0.1734,-0.08,-0.0356,1.2636,-0.0124,-0.0585,-0.0013,-0.3019,0.0059,-0.049,-0.2761,0.0776,-0.0453,-0.0613,-0.0974,0.0563,-0.1711,-0.0124,0.7003,-0.1331,-0.0058,-0.1675,0.1476,0.1476,-0.1104,0.0047,-0.0316,0.0607,0.0086,-0.0771,0.0603,-0.0585,-0.1331,1.3045,0.1796,0.1845,-0.1054,-0.1602,-0.0886,0.0132,0.047,0.0443,-0.1859,-0.3305,-0.1093,-0.0013,-0.0058,0.1796,0.7856],"n":12,"log":[0.5,0.434,0.491,0.518,0.562,0.576,0.62,0.452,0.535,0.655,0.686,0.5]};
if (typeof module !== 'undefined' && module.exports) module.exports = { DEMO_ITEMS, CATALOG, DEMO_TASTE };
