// Shared between the browser app and the Vercel API.

export const CATS = [
  ['tee', '上衣', 'T恤、短袖或長袖上衣、POLO衫、有領短版上衣'],
  ['shirt', '襯衫', '前排扣的襯衫或罩衫'],
  ['vest', '背心', '無袖背心、針織背心、坦克背心'],
  ['sweater', '毛衣/大學T', '毛衣、針織衫、大學T、帽T（套頭）'],
  ['jacket', '外套', '外套、夾克、拉鍊連帽外套、襯衫外套、大衣'],
  ['set', '套裝', '一張照片裡同時有兩件以上一起穿的衣服'],
  ['dress', '洋裝', '洋裝、連身裙、連身褲'],
  ['pants', '褲子', '長褲、牛仔褲、寬褲'],
  ['shorts', '短褲', '短褲'],
  ['skirt', '裙子', '短裙、長裙、百褶裙'],
  ['shoes', '鞋子', '各種鞋子'],
  ['socks', '襪子', '襪子、長襪'],
  ['bag', '包包', '後背包、斜背包、托特包'],
  ['hat', '帽子', '毛帽、貝雷帽、棒球帽'],
  ['glasses', '眼鏡', '眼鏡、墨鏡'],
  ['tie', '領帶', '領帶、領結'],
  ['acc', '其他配件', '圍巾、皮帶、首飾等'],
];

export const CAT_KEYS = new Set(CATS.map((c) => c[0]));

export function catName(key) {
  const k = key === 'hoodie' ? 'sweater' : key;
  const c = CATS.find((x) => x[0] === k);
  return c ? c[1] : '其他';
}

/** The instruction sent to the vision model together with the photo. */
export function buildPrompt(cat) {
  const list = CATS.map((c) => `${c[0]} = ${c[1]}：${c[2]}`).join('\n');
  const known = cat && CAT_KEYS.has(cat);
  return `You are the eyes of a pixel-art wardrobe app. The image is a photo of ONE clothing item or accessory (it may be worn by a person, on a hanger, or laid flat). Ignore people and background.
${known ? `The owner says it is: ${cat} (${catName(cat)}). Use exactly that category.` : 'Classify it precisely. Sleeveless knit = vest; front buttons = shirt; worn open over other clothes = jacket; two or more garments shown together = set.'}
Categories (key = label: what belongs):
${list}
Reply with only this JSON:
{"category":"<key>","confidence":<0..1>,"name":"<Traditional Chinese, 4-14 characters, colour + material/pattern + style, like 咖色白邊麻花針織背心 or 水洗灰藍色寬版牛仔褲>","box":[x0,y0,x1,y1]}
box = tight bounding box of the main item as fractions of image width and height (0..1); for a pair of shoes or socks include both.
If there is no clothing item, use "category":"none".`;
}

/** Read a JSON object out of a model reply, tolerating code fences and a sentence around it. */
export function parseLooseJson(text) {
  if (typeof text !== 'string') return null;
  const t = text.trim();
  const tries = [t];
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) tries.push(fence[1]);
  const a = t.indexOf('{');
  const b = t.lastIndexOf('}');
  if (a >= 0 && b > a) tries.push(t.slice(a, b + 1));
  for (const s of tries) {
    try {
      const v = JSON.parse(s);
      if (v && typeof v === 'object' && !Array.isArray(v)) return v;
    } catch {
      /* try the next shape */
    }
  }
  return null;
}

/** Clean what the model said into {cat, conf, name, box}. Never throws. */
export function normalizeResult(r, lockedCat) {
  const out = { cat: null, conf: 0, name: '', box: null };
  if (!r || typeof r !== 'object') return out;
  if (r.category === 'none') out.cat = 'none';
  else if (CAT_KEYS.has(r.category)) out.cat = r.category;
  if (lockedCat && CAT_KEYS.has(lockedCat) && out.cat !== 'none') out.cat = lockedCat;
  const c = Number(r.confidence);
  out.conf = Number.isFinite(c) ? Math.max(0, Math.min(1, c)) : 0;
  if (typeof r.name === 'string') out.name = r.name.replace(/[<>]/g, '').trim().slice(0, 24);
  const bx = r.box;
  if (Array.isArray(bx) && bx.length === 4 && bx.every((v) => typeof v === 'number' && v >= 0 && v <= 1)) {
    if (bx[2] - bx[0] >= 0.08 && bx[3] - bx[1] >= 0.08) out.box = bx;
  }
  return out;
}

/** The owner's 32 pixel sprites that ship with the site. */
export const MATERIALS = [
  ['a00', '咖色白邊麻花針織背心', 'vest'], ['a01', '深灰防水拉鍊外套', 'jacket'], ['a02', '深紫藍色短版襯衫', 'shirt'],
  ['a03', '深藍直條紋排扣短袖上衣', 'tee'], ['a04', '深藍色白米條紋徽章針織背心', 'vest'], ['a05', '淺灰色白邊短版有領上衣', 'tee'],
  ['a06', '炭灰翻領泡袖襯衫外套', 'jacket'], ['a07', '短版藍白條紋襯衫', 'shirt'], ['a08', '米黑格紋法蘭絨襯衫外套', 'jacket'],
  ['a09', '素面白色短袖有領襯衫', 'shirt'], ['a10', '霧藍色星星印花拉鍊連帽外套', 'jacket'], ['a11', '黑色印花短袖 T 恤', 'tee'],
  ['a12', '黑色白領印花短版大學 T', 'sweater'], ['a13', '棕色格紋百褶短裙', 'skirt'], ['a14', '水洗灰藍色寬版牛仔褲', 'pants'],
  ['a15', '深灰色西裝打褶短褲', 'shorts'], ['a16', '花朵刺繡深灰牛仔短褲', 'shorts'], ['a17', '黑色牛仔短裙', 'skirt'],
  ['a18', '格紋襯衫＋白上衣＋深灰牛仔短裙', 'set'], ['a19', '深藍色短版襯衫＋藍白格紋領帶', 'set'],
  ['a20', '白襯衫＋咖色白邊麻花針織背心', 'set'], ['a21', '白襯衫＋深藍徽章學院風針織背心', 'set'],
  ['a22', '深灰色針織毛帽', 'hat'], ['a23', '淺粉色毛絨帽', 'hat'], ['a24', '灰色後背包', 'bag'],
  ['a25', '白灰配色復古運動鞋', 'shoes'], ['a26', '白色中筒襪', 'socks'], ['a27', '白色及膝長襪', 'socks'],
  ['a28', '藍白格紋領帶', 'tie'], ['a29', '金框多邊形細框眼鏡', 'glasses'], ['a30', '黑色可調式斜背包', 'bag'],
  ['a31', '黑色帆布托特包', 'bag'],
];

/* ---------- finding every item in one photo ---------- */

/** English words for the redraw prompt. */
export const CAT_EN = {
  tee: 'top / T-shirt', shirt: 'button-up shirt', vest: 'sleeveless vest', sweater: 'sweater / sweatshirt',
  jacket: 'jacket', set: 'outfit set', dress: 'dress', pants: 'pair of trousers', shorts: 'pair of shorts',
  skirt: 'skirt', shoes: 'pair of shoes', socks: 'pair of socks', bag: 'bag', hat: 'hat', glasses: 'pair of glasses',
  tie: 'necktie', acc: 'accessory',
};

export function buildDetectPrompt(cat) {
  const list = CATS.filter((c) => c[0] !== 'set').map((c) => `${c[0]} = ${c[1]}：${c[2]}`).join('\n');
  const only = cat && CAT_KEYS.has(cat) && cat !== 'set'
    ? `The owner is adding a ${cat} (${catName(cat)}). Return only the most prominent item of that category, using that category.`
    : 'Find EVERY distinct clothing item and accessory in the photo (worn by a person, hanging, folded or laid flat), up to 6, most prominent first. List each garment separately: a top and a skirt are two items. A pair of shoes or socks is one item.';
  return `You are the eyes of a pixel-art wardrobe app. ${only}
Ignore people, faces, skin, furniture and background.
Categories (key = label: what belongs):
${list}
Reply with only this JSON:
{"items":[{"category":"<key>","confidence":<0..1>,"name":"<Traditional Chinese, 4-14 characters, colour + material/pattern + style, like 咖色白邊麻花針織背心 or 水洗灰藍色寬版牛仔褲>","box":[x0,y0,x1,y1]}]}
box = bounding box of that item as fractions of image width and height (0..1), including parts that are partly hidden.
If there is no clothing item, reply {"items":[]}.`;
}

/** Clean the detector's reply into at most 6 items of {cat, conf, name, box}. */
export function normalizeItems(r, lockedCat) {
  const raw = r && Array.isArray(r.items) ? r.items : Array.isArray(r) ? r : [];
  const out = [];
  for (const it of raw) {
    const n = normalizeResult(it, lockedCat && lockedCat !== 'set' ? lockedCat : null);
    if (!n.cat || n.cat === 'none') continue;
    out.push(n);
    if (out.length >= 6) break;
  }
  return out;
}

/** The redraw instruction for the image model. Image 1 = the photo crop, images 2-3 = style examples. */
export function buildRenderPrompt(cat, name) {
  const what = CAT_EN[cat] || 'clothing item';
  const desc = typeof name === 'string' && name ? ` (${name.replace(/[^\p{L}\p{N} +＋\-]/gu, '').slice(0, 24)})` : '';
  return `Image 1 is a photo that contains a ${what}${desc}. Images 2 and 3 show the exact art style to use.
Redraw ONLY that ${what} from image 1 as one complete pixel-art game inventory item sprite, in exactly the same style as images 2 and 3:
front view, laid flat and symmetrical, the whole item visible and complete (rebuild any part that is hidden, folded, worn on a body or cut off by the photo),
keep its real colours, pattern, print, buttons, pockets and other details, chunky visible pixels, a dark 1-2 pixel outline, simple cel shading,
centred with empty space around it, plain pure white background. No person, no mannequin, no hanger, no text, no shadow, no other objects.`;
}

/** Which of the shipped sprites to show the image model as style examples for a category. */
const REF_BY_CAT = {
  tee: ['a11', 'a03'], shirt: ['a09', 'a07'], vest: ['a00', 'a04'], sweater: ['a12', 'a00'], jacket: ['a10', 'a08'],
  set: ['a20', 'a18'], dress: ['a18', 'a13'], pants: ['a14', 'a16'], shorts: ['a15', 'a16'], skirt: ['a13', 'a17'],
  shoes: ['a25', 'a24'], socks: ['a27', 'a26'], bag: ['a30', 'a24'], hat: ['a22', 'a23'], glasses: ['a29', 'a28'],
  tie: ['a28', 'a19'], acc: ['a29', 'a23'],
};
export function refsFor(cat) {
  return REF_BY_CAT[cat] || ['a11', 'a14'];
}
