// Only the approved room/time combinations have aligned character and occlusion layers.
const actions = { living: "sit", wardrobe: "mirror", kitchen: "cook", bedroom: "sit" };
const furniture = {
  "white-roses": "balcony-white-roses",
  "music-box": "living-music-box",
  "ink-pen": "wardrobe-ink-pen",
  "window-lamp": "living-window-lamp-on",
  "blue-wallpaper": "wardrobe-deepsea-wallpaper",
  "reading-chair": "living-reading-chair",
};

export function thumbnail(id) {
  const name = { "blue-wallpaper": "deepsea-wallpaper", "window-lamp": "window-lamp-on" }[id] || id;
  return "/muse/props/thumbnails/thumb-" + name + ".webp";
}

export function isBedroomLampPlaced(bed) {
  return bed.lampPlaced ?? Boolean(bed.lamp || bed.tint);
}

export function roomScene(room, role, items, bed, watering) {
  const layers = [];
  function add(file, className = "", alt = "") {
    layers.push({ src: "/muse/" + file + ".webp", className, alt });
  }
  const time = room === "bedroom" ? "night" : "day";
  add("backgrounds/room-" + room + "-" + time, "house-room-art");
  const props = items.filter(item => furniture[item.id]);
  function place(item) {
    add("props/placed/placed-" + furniture[item.id], "placed-item", item.name);
  }
  props.filter(item => item.category === "布置").forEach(place);
  if (room === "bedroom" && bed.blanket) {
    add("props/placed/placed-bedroom-blanket", "bed-surface-blanket", "柔软毛毯");
  }
  const balcony = "room-layers/balcony/";
  if (room === "balcony") {
    const base = balcony + "living-" + role + "-balcony-home-";
    add(base + (watering ? "water-shadow" : "idle-shadow"));
    add(balcony + "balcony-potted-rosemary-layer", "", "迷迭香");
    add(base + (watering ? "water-char-no-can" : "idle-layer"), "house-character");
    if (watering) {
      add(balcony + "balcony-watering-can-" + role + "-layer");
      add(balcony + "balcony-water-stream-" + role + "-layer");
    }
  } else {
    const base = "room-layers/living-" + role + "-" + room + "-home-" + actions[room];
    add(base + "-shadow");
    add(base + "-layer", "house-character");
  }
  if (room === "living") add("room-layers/living-coffee-table-occlusion");
  if (room === "kitchen") {
    add("backgrounds/room-kitchen-foreground");
    add("room-layers/kitchen-pendant-occlusion");
  }
  if (room === "bedroom" && isBedroomLampPlaced(bed)) {
    add("props/placed/placed-bedroom-lamp-" + (bed.lamp ? "on" : "off"), "", "床前灯");
    if (bed.lamp) add("props/overlays/overlay-bedroom-lamp-glow", "bed-front-lamp-preview");
  }
  props.filter(item => item.category === "礼物").forEach(place);
  if (props.some(item => item.id === "window-lamp")) add("props/overlays/overlay-living-window-lamp-glow");
  return layers;
}

export function homePortrait(role, look, tone, phase, responding) {
  const standard = role === "chiyan" ? "linen" : "butler";
  const outfit = { moon: "formal", warm: "home", guard: "formal", auto: "home" }[look] || look;
  const emotion = ["warm", "guard"].includes(look) ? look
    : ["warm", "guard", "concern"].includes(tone) ? tone : "calm";
  const prefix = "home-" + role + "-" + outfit + "-";
  if (phase === "day" && outfit === standard && emotion === "calm" && !responding) {
    const base = "/muse/home-sitting/" + prefix + "sitting-calm-";
    return { src: base + "layer-v3.webp", shadow: base + "shadow-v3.webp" };
  }
  const pose = responding ? "gesture" : "standing";
  return { src: "/muse/characters/" + prefix + pose + "-" + emotion + ".webp" };
}

export const taskArt = {
  "意面": "task-kitchen-spaghetti",
  "奶油": "task-kitchen-cream",
  "淡奶油": "task-kitchen-cream",
  "香草": "task-kitchen-vanilla",
  "热酱": "task-kitchen-hot-sauce",
  "成品意面": "task-kitchen-pasta-dish",
  "蒸汽层": "task-kitchen-steam",
  "海盐": "task-kitchen-sea-salt",
  "迷迭香": "task-kitchen-rosemary",
  "罗勒": "task-balcony-potted-basil",
  "嫩菠菜": "task-kitchen-spinach",
  "柠檬皮屑": "task-kitchen-lemon",
  "帕玛森": "task-kitchen-cheese",
  "小土豆": "task-kitchen-potato",
  "甜洋葱": "task-kitchen-onion",
  "香草卡仕达": "task-kitchen-custard",
  "焙火乌龙": "task-kitchen-oolong-tea",
  "冰块": "task-kitchen-ice-cubes",
  "咖啡豆": "task-kitchen-coffee-beans",
  "炖汤锅": "task-kitchen-stew-pot",
  "草莓挞": "task-kitchen-strawberry-tart",
  "糖霜": "task-kitchen-frosting",
  "薄荷": "task-kitchen-mint",
  "伯爵茶罐": "task-kitchen-earl-grey-tin",
  "桂花": "task-kitchen-osmanthus",
  "辣椒": "task-kitchen-chili",
  "薄荷糖": "task-kitchen-mint-candy",
  "热茶杯": "task-kitchen-hot-tea-cup",
  "口蘑": "task-kitchen-mushrooms",
  "菠菜": "task-kitchen-spinach",
  "柠檬": "task-kitchen-lemon",
  "胡椒": "task-kitchen-black-pepper",
  "芝士": "task-kitchen-cheese",
  "白身鱼": "task-kitchen-white-fish",
  "土豆": "task-kitchen-potato",
  "番茄": "task-kitchen-tomato",
  "洋葱": "task-kitchen-onion",
  "黄油": "task-kitchen-butter",
  "莓果": "task-kitchen-berries",
  "卡仕达": "task-kitchen-custard",
  "黑巧": "task-kitchen-dark-chocolate",
  "杏仁": "task-kitchen-almonds",
  "乌龙茶": "task-kitchen-oolong-tea",
  "白桃": "task-kitchen-white-peach",
  "蜂蜜": "task-kitchen-honey",
  "牛奶": "task-kitchen-milk",
  "雾银缎面": "task-wardrobe-mist-silver-satin",
  "暖橘绒布": "task-wardrobe-warm-orange-velvet",
  "白亚麻": "task-wardrobe-white-linen",
  "草图底板": "task-wardrobe-sketch-board",
  "海报框": "task-wardrobe-poster-frame",
  "印章": "task-wardrobe-stamp-seal",
  "银月胸针": "task-wardrobe-silver-moon-brooch",
  "深蓝宝石": "task-wardrobe-deep-blue-gem",
  "塑料笑脸": "task-wardrobe-plastic-smiley",
  "星星配饰": "task-wardrobe-star-accessory",
  "镜面": "task-wardrobe-mirror",
  "衣架": "task-wardrobe-hanger",
  "收纳衣袋": "task-wardrobe-garment-bag",
  "空白便签": "task-wardrobe-blank-note",
  "空花器": "task-living-empty-vase",
  "浅紫鸢尾": "task-living-light-purple-iris",
  "塑料花": "task-living-plastic-flower",
  "黑丝带": "task-living-black-ribbon",
  "唱片": "task-living-vinyl-record",
  "耳机": "task-living-headphones",
  "录音台": "task-living-recording-console",
  "节拍灯": "task-living-metronome-light",
  "书堆": "task-living-book-stack",
  "毛毯": "task-living-blanket",
  "小夜灯": "task-living-night-light",
  "文件": "task-living-documents",
  "风扇": "task-living-fan",
  "干花": "task-balcony-dried-flowers",
  "空花盆": "task-balcony-empty-flowerpot",
  "白郁金香": "task-balcony-white-tulip",
  "浅粉玫瑰": "task-balcony-light-pink-rose",
  "塑料气球": "task-balcony-plastic-balloon",
  "干枝": "task-balcony-dry-branch",
  "烤栗子": "task-balcony-roasted-chestnuts",
  "旧书": "task-balcony-old-book",
  "展馆票": "task-balcony-exhibition-ticket",
  "画框": "task-balcony-picture-frame",
  "纪念册": "task-balcony-memorial-album",
  "信封": "task-balcony-envelope",
  "云朵层": "task-balcony-cloud-layer",
  "潮汐灯罩": "task-realm-tide-lampshade",
  "月光石": "task-realm-moonstone",
  "灯座": "task-realm-lamp-base",
  "空信纸": "task-realm-blank-letter-paper",
  "火漆印": "task-realm-wax-seal",
  "星图底板": "task-realm-star-map-board",
  "墨点": "task-realm-ink-drops",
  "玻璃雾气层": "task-realm-glass-mist",
  "柔软毛毯": "task-living-blanket",
  "会议文件": "task-living-documents",
  "冷风扇": "task-living-fan",
  "纯白亚麻": "task-wardrobe-white-linen",
  "荧光塑料花": "task-living-plastic-flower",
  "黑色丝带": "task-living-black-ribbon",
  "伯爵茶": "task-kitchen-earl-grey-tin",
  "荧光星星": "task-wardrobe-star-accessory",
  "压上最后的印章": "task-wardrobe-stamp-seal",
  "买一串烤栗子": "task-balcony-roasted-chestnuts",
  "看看旧书摊": "task-balcony-old-book",
  "在纪念册写下日期": "task-balcony-memorial-album",
  "听一张旧唱片": "task-living-vinyl-record",
  "读完一封信": "task-balcony-envelope",
  "看窗外的云": "task-balcony-cloud-layer",
  "擦净灯罩": "task-realm-tide-lampshade",
  "放入月光石": "task-realm-moonstone",
  "轻轻转动底座": "task-realm-lamp-base",
  "雾气玻璃": "task-realm-glass-mist",
};
