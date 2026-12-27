insert into content_items (
  id, content_type, scene, title, payload, tags, weight, cooldown_days, relationship_min
)
values
  (
    'rain-window-reading', '居家', 'living', '雨窗共读',
    $${"category":"居家","kind":"choice","scene":"雨点落在窗沿，他把书翻到夹着银叶书签的那一页。","prompt":"今晚想从哪一种故事开始？","options":["一封旧时来信","一段海上游记","一册设计手稿"],"answer":0,"memory":"下雨的晚上，我们在窗边读完了一封旧时来信。","keepsake":"银叶书签","location":{"room":"living","objectId":"rain-window","label":"落雨的窗","x":16,"y":38}}$$::jsonb,
    array['choice', '雨天', '共读'], 115, 1, 0
  ),
  (
    'vinyl-duet', '音乐', 'living', '唱片里的二重奏',
    $${"category":"音乐","kind":"pair","scene":"唱针落下前，他让你挑两种声音留在今晚。","prompt":"自由搭配两种音色，组成你们的二重奏。","options":["大提琴","钢琴","玻璃风铃","手碟"],"answer":[0,1],"memory":"我们用大提琴和钢琴拼出了一段夜晚的二重奏。","keepsake":"双声唱片标","location":{"room":"living","objectId":"duet-player","label":"亮着灯的唱片机","x":72,"y":45}}$$::jsonb,
    array['pair', '乐理', '自由搭配'], 110, 1, 1
  ),
  (
    'photo-album-order', '居家', 'living', '相册的新一页',
    $${"category":"居家","kind":"sequence","scene":"茶几上散着几张照片，他等你决定它们被保存的顺序。","prompt":"按你喜欢的方式完成这一页相册。","options":["挑选底纸","排好照片","写下日期"],"answer":[0,1,2],"memory":"我们一起整理了相册的新一页，还在角落写下日期。","keepsake":"月白相纸","location":{"room":"living","objectId":"photo-table","label":"摊开的相册","x":38,"y":68}}$$::jsonb,
    array['sequence', '回忆', '整理'], 100, 2, 0
  ),
  (
    'candle-story', '委托', 'living', '烛光停电夜',
    $${"category":"委托","kind":"choice","scene":"灯忽然暗了，他点起一支蜡烛，反而不急着恢复照明。","prompt":"这段意外空出来的时间，你想怎么度过？","options":["轮流讲一个秘密","靠在一起听雨","把影子变成小剧场"],"answer":2,"memory":"停电的夜里，我们用烛光和影子演了一场小剧。","keepsake":"短烛余光","location":{"room":"living","objectId":"candle-corner","label":"摇晃的烛光","x":91,"y":61}}$$::jsonb,
    array['choice', '随机委托', '夜晚'], 95, 2, 2
  ),
  (
    'sunrise-breakfast', '料理', 'kitchen', '晨光早餐盘',
    $${"category":"料理","kind":"pair","scene":"晨光刚落进厨房，他把空餐盘推到你面前。","prompt":"自由选两样，搭配今天的早餐。","options":["溏心蛋","烤番茄","蜂蜜吐司","咸奶油蘑菇"],"answer":[0,2],"memory":"我们在晨光里搭配了一份只属于今天的早餐。","keepsake":"晨光餐巾","location":{"room":"kitchen","objectId":"breakfast-counter","label":"空着的早餐盘","x":18,"y":62}}$$::jsonb,
    array['pair', '早餐', '自由料理'], 115, 1, 0
  ),
  (
    'soup-seasoning', '料理', 'kitchen', '汤锅的最后调味',
    $${"category":"料理","kind":"choice","scene":"汤已经熬好，他把最后一次调味交给你。","prompt":"你想让这锅汤留下怎样的尾调？","options":["一点柠檬清香","一撮黑胡椒","一勺温和奶油"],"answer":0,"memory":"汤出锅前，我们替它留下了一点明亮的柠檬香。","keepsake":"白瓷调味碟","location":{"room":"kitchen","objectId":"soup-ladle","label":"冒着热气的汤勺","x":33,"y":43}}$$::jsonb,
    array['choice', '调味', '料理'], 105, 1, 0
  ),
  (
    'recipe-note-order', '料理', 'kitchen', '被打乱的菜谱',
    $${"category":"料理","kind":"sequence","scene":"一阵风把菜谱页吹乱，他按住纸角等你重新排好。","prompt":"把这份临时菜谱恢复成可执行的顺序。","options":["准备食材","控制火候","装盘留香"],"answer":[0,1,2],"memory":"我们把被风吹乱的菜谱重新整理好了。","keepsake":"系绳菜谱页","location":{"room":"kitchen","objectId":"recipe-board","label":"散开的菜谱页","x":66,"y":68}}$$::jsonb,
    array['sequence', '料理', '小任务'], 100, 2, 1
  ),
  (
    'fruit-sparkling-water', '料理', 'kitchen', '夏日气泡调饮',
    $${"category":"料理","kind":"pair","scene":"玻璃杯里跳着细小气泡，他问你今天想要什么颜色。","prompt":"自由搭配两种果香，调出你们的夏日饮品。","options":["白桃","青柠","蓝莓","桂花"],"answer":[0,1],"memory":"我们用白桃和青柠调了一杯清亮的气泡饮。","keepsake":"透明气泡杯签","location":{"room":"kitchen","objectId":"sparkling-glass","label":"冒泡的玻璃杯","x":91,"y":57}}$$::jsonb,
    array['pair', '调饮', '自由搭配'], 110, 1, 0
  ),
  (
    'ribbon-palette', '设计', 'wardrobe', '礼盒的缎带',
    $${"category":"设计","kind":"pair","scene":"他准备送出一份礼物，却把最后两条缎带留给你决定。","prompt":"自由搭配两种颜色，完成这份礼盒。","options":["月白","深海蓝","雾紫","暖金"],"answer":[0,1],"memory":"我们用月白和深海蓝缎带系好了一份礼物。","keepsake":"双色缎带结","location":{"room":"wardrobe","objectId":"ribbon-drawer","label":"打开的缎带抽屉","x":17,"y":61}}$$::jsonb,
    array['pair', '配色', '设计'], 115, 1, 0
  ),
  (
    'evening-fragrance', '设计', 'wardrobe', '今晚的衣香',
    $${"category":"设计","kind":"choice","scene":"换好衣服后，他低头看向三支气味试纸。","prompt":"替今晚选一种靠近时才会闻见的气息。","options":["冷杉与雪","白茶与鸢尾","海盐与木香"],"answer":1,"memory":"出门前，我替他选了白茶与鸢尾的气息。","keepsake":"鸢尾试香纸","location":{"room":"wardrobe","objectId":"scent-tray","label":"银色试香盘","x":47,"y":44}}$$::jsonb,
    array['choice', '香气', '换装'], 100, 2, 1
  ),
  (
    'cufflink-order', '设计', 'wardrobe', '袖扣陈列盒',
    $${"category":"设计","kind":"sequence","scene":"陈列盒刚送到，他让你决定新袖扣被收好的方式。","prompt":"按顺序完成这次小小的整理。","options":["擦亮金属边","按材质归位","合上玻璃盖"],"answer":[0,1,2],"memory":"我们一起整理好了他的袖扣陈列盒。","keepsake":"银边收纳签","location":{"room":"wardrobe","objectId":"cufflink-case","label":"袖扣陈列盒","x":68,"y":66}}$$::jsonb,
    array['sequence', '收纳', '设计'], 95, 2, 0
  ),
  (
    'sketch-color', '设计', 'wardrobe', '未完成的配色稿',
    $${"category":"设计","kind":"choice","scene":"设计稿只差最后一块颜色，他把画笔放到你手边。","prompt":"你希望最后的留白落下哪一种颜色？","options":["雾银","潮汐蓝","晨曦金"],"answer":0,"memory":"我替他的配色稿补上了最后一块雾银。","keepsake":"雾银色卡","location":{"room":"wardrobe","objectId":"color-sketch","label":"未完成的配色稿","x":79,"y":36}}$$::jsonb,
    array['choice', '配色', '创作'], 110, 1, 2
  ),
  (
    'pillow-note', '居家', 'bedroom', '枕边短笺',
    $${"category":"居家","kind":"choice","scene":"睡前，他在枕边发现一张还没写字的小卡片。","prompt":"想在今晚留下哪一句话？","options":["明天也要见面","今晚辛苦了","醒来先想起我"],"answer":2,"memory":"我在枕边留下一句，醒来要先想起我。","keepsake":"枕边短笺","location":{"room":"bedroom","objectId":"pillow-card","label":"枕边的小卡片","x":22,"y":67}}$$::jsonb,
    array['choice', '睡前', '来信'], 120, 1, 0
  ),
  (
    'night-reading', '居家', 'bedroom', '睡前读物',
    $${"category":"居家","kind":"pair","scene":"他靠在床头，把两本书的位置留给你。","prompt":"自由选两种内容，拼成今晚的睡前读物。","options":["短篇小说","旅行随笔","星图图鉴","甜点手记"],"answer":[0,2],"memory":"睡前，我们读了一篇短故事和几页星图。","keepsake":"夜读折页","location":{"room":"bedroom","objectId":"night-books","label":"床头的几本书","x":36,"y":43}}$$::jsonb,
    array['pair', '共读', '睡前'], 105, 1, 0
  ),
  (
    'bedside-drawer-order', '居家', 'bedroom', '床头抽屉',
    $${"category":"居家","kind":"sequence","scene":"床头抽屉有些乱，他嘴上说不用管，却已经给你让开位置。","prompt":"按顺序整理这个只属于你们的小抽屉。","options":["取出旧票根","分类小物件","放回纪念盒"],"answer":[0,1,2],"memory":"我们把床头抽屉整理成了共同纪念的一角。","keepsake":"小抽屉标签","location":{"room":"bedroom","objectId":"bedside-drawer","label":"半开的床头抽屉","x":66,"y":58}}$$::jsonb,
    array['sequence', '整理', '回忆'], 95, 2, 1
  ),
  (
    'morning-outfit', '换装', 'bedroom', '明早穿什么',
    $${"category":"换装","kind":"choice","scene":"临睡前，他忽然问你明早想先看见怎样的他。","prompt":"替明天清晨选一种轻松的穿搭气质。","options":["柔软针织衫","清爽白衬衫","慵懒居家外套"],"answer":0,"memory":"睡前，我替他选好了明早的柔软针织衫。","keepsake":"晨间衣签","location":{"room":"bedroom","objectId":"morning-clothes","label":"挂好的明日衣服","x":91,"y":34}}$$::jsonb,
    array['choice', '换装', '清晨'], 110, 1, 2
  )
on conflict (id) do nothing;
