# 海岛手账 · 色彩层级

目标：保留 Animal Island/日系手账的识别度，让文章和核心操作成为主角，避免所有功能组件都以高饱和色争夺注意力。主题独立，不更改清新风、茶室、评论系统或卡片几何尺寸。

## 设计规则

| 角色 | 表现 |
| --- | --- |
| 主角：文章、阅读动作、活动区 | 单一强调色；主要按钮和绿色丝带有对比，文章用干净纸面、封面原色。 |
| 配角：数据、导航、资料、目录 | 奶油纸面/暗色暖纸，普通卡片边框中性，标签、元信息退到辅助墨色。数据颜色仅用于图表、状态和局部图标。 |
| 装饰：胶带、邮票、动物 | 原有原创素材和海岛物件保留，减少重复装饰存在感；不修改正文图片。 |
| 例外：已配置的独立背景、自定义表面、壁纸覆盖、时钟/音乐专门设计 | 不覆盖用户的背景、透明设置和组件结构。纯色背景在支持 contrast-color 的浏览器自动切换墨色。 |

## 三档色彩强度（island.colorIntensity）

- calm：清爽手账（默认），中性纸面、强调色集中在主要交互，装饰较柔和。
- journal：手账，中性主内容与局部浅色点缀、更多贴纸。
- vivid：缤纷，保留调整前的主题色彩和纹理，只修正文字对比度。
- 与原有 colorStyle（取色算法）、accent、paperPattern、cardPatternMode、壁纸和组件背景独立，可组合。无有效值时回到 calm。
- 后台主题外观及组件工作台均可设置；访客外观面板可选择自己的偏好，Cookie/localStorage 持久化；后台预览使用独立草稿，不读取访客偏好。

## 来源与素材

借鉴了 [Animal Island 设计规范](https://github.com/guokaigdg/animal-island-ui/blob/main/docs/design-system/design-rules.md) 的奶油纸、单强调色和地棕字，以及 [FlatPaper](https://github.com/Homulilly/hexo-theme-flatpaper)、[Ephemera](https://ephemera.kerrshift.com/) 的局部纸面装饰原则。原有 Naive Icons 和原创动物插画均保留，没有复制参考站非公开或限制再分发的素材，也没有新增外部图片请求。

## 验收

在 web 目录先完成 Astro check/build，再执行：

- node --test scripts/island-color-intensity.test.mjs
- node scripts/island-color-intensity-smoke.mjs（隔离前台 28741 / 测试 API 28742）
- node scripts/island-color-intensity-admin-smoke.mjs（隔离后台 15284，浏览器请求拦截测试原有安全预览契约）
- admin 目录 tsc -b --pretty false

真实浏览器截图位于 web/.local/color-hierarchy，均使用原创测试数据，并未写正式博客配置。
