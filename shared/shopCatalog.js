const catalog = [
  { id: "moon-coat", category: "外观", sceneRoom: "bedroom", name: "月白长外套", priceCents: 1200, detail: "收进卧室衣橱，之后可以随时换上这套月白外观。", reaction: "他低头理好衣袖，说这身是为你留的。", memory: "你为他选了一件月白长外套。" },
  { id: "silver-hairpin", category: "外观", sceneRoom: "bedroom", name: "银羽发饰", priceCents: 600, detail: "收进卧室衣橱，在穿衣镜前随时为他戴上。", reaction: "他抬手碰了碰发饰，别开脸说还算合适。", memory: "你替他别上了一枚银羽发饰。" },
  { id: "evening-suit", category: "外观", sceneRoom: "bedroom", name: "暮色礼服", priceCents: 1800, detail: "收进卧室衣橱，为晚间展览与特别约会准备。", reaction: "他在镜前停了一瞬，回头问你是不是喜欢。", memory: "他穿上了你挑的暮色礼服。" },
  { id: "white-roses", category: "礼物", sceneRoom: "balcony", name: "一束白玫瑰", priceCents: 600, detail: "把花束放到阳台花架，触发一封简短回信。", reaction: "他把花放到窗边，替你写了一封只有三行的信。", memory: "你送给他一束白玫瑰。" },
  { id: "music-box", category: "礼物", sceneRoom: "living", name: "口袋音乐盒", priceCents: 1200, detail: "把音乐盒放到客厅茶几，触发专属旋律片段。", reaction: "他转动发条，让旋律在夜里慢慢响完。", memory: "你送给他一只口袋音乐盒。" },
  { id: "ink-pen", category: "礼物", sceneRoom: "wardrobe", name: "星墨钢笔", priceCents: 800, detail: "把钢笔放到设计桌，触发一首即兴短诗。", reaction: "他用新钢笔写下一句诗，却不肯让你立刻看完。", memory: "你送给他一支星墨钢笔。" },
  { id: "window-lamp", category: "布置", sceneRoom: "living", name: "窗边琥珀灯", priceCents: 800, detail: "让客厅窗边多一盏可在晚间点亮的灯。", reaction: "他把灯调得很暗，说这样你回来时不会刺眼。", memory: "我们在窗边添了一盏琥珀灯。" },
  { id: "blue-wallpaper", category: "布置", sceneRoom: "wardrobe", name: "深海壁纸", priceCents: 1200, detail: "为衣帽间换上一面深蓝色的静谧墙面。", reaction: "他站在新墙面前，说这颜色像一段不被打扰的海。", memory: "我们给小屋换上了深海壁纸。" },
  { id: "reading-chair", category: "布置", sceneRoom: "living", name: "共读单椅", priceCents: 1800, detail: "在客厅窗边布置一处共读角落。", reaction: "他把书摊在扶手上，示意你坐近一点。", memory: "靠窗的位置多了一把我们一起选的单椅。" },
];

function money(cents) {
  return (cents / 100).toFixed(2);
}

export const livingShopItems = Object.freeze(catalog.map((item) => Object.freeze({
  ...item,
  productId: `heart_shop__${item.id}`,
  amount: money(item.priceCents),
  price: `¥${Number(money(item.priceCents))}`,
})));

export function getShopItemByProductId(productId) {
  return livingShopItems.find((item) => item.productId === productId) || null;
}

export function getShopItemById(itemId) {
  return livingShopItems.find((item) => item.id === itemId) || null;
}
