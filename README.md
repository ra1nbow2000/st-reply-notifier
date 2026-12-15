# st-reply-notifier 回复通知器

[English](#english) below.

SillyTavern 扩展：AI 回复完成或失败时，通过 **提示音 / 标签页闪烁 / 桌面通知** 三条完全独立的通道提醒你。挂后台写小说、切去干别的，回复好了、生成挂了，都能第一时间知道。

基于 [RaphllA/vertin-tips](https://github.com/RaphllA/vertin-tips) 重构升级（MIT 协议，感谢原作者）。

## 为什么用这个

- **成功与失败对称提示** —— 原版只有成功才闪标签页，失败了毫无动静；本版失败闪【生成失败！】并弹桌面通知，无声场景不抓瞎
- **三通道互相独立** —— 关掉提示音（或音效选「无」、浏览器拦截自动播放、系统静音）时，标签页闪烁与桌面通知照常工作
- **失败原因不再一闪而过** —— 生成相关的 API 错误提示改为常驻，手动点掉才消失；其他提示不受影响
- **手动停止不打扰** —— 你自己点的停止，不算失败，不响不闪
- **内置 33 个提示音** —— 曼波、哈基米、叮咚鸡……直接选；也支持上传自己的音频（存浏览器 IndexedDB，不上传服务器）
- **零网络请求** —— 音效清单固定写死，不扫描、不探测、不发任何额外请求

## 安装

```bash
cd SillyTavern/public/scripts/extensions/third-party
git clone https://github.com/ra1nbow2000/st-reply-notifier
```

然后**硬刷新**所有开着的 SillyTavern 页面（Ctrl+Shift+R），在「扩展 → 回复通知器」里开启想要的通知通道。

从 vertin-tips 升级的用户：设置与自定义音效自动迁移，无需手动处理。建议删掉旧的 `third-party/vertin-tips` 目录，两个同时装会提示两遍。

## 通道说明

| 通道 | 触发条件 | 成功 | 失败 |
|---|---|---|---|
| 提示音 | 扩展面板开关 | 播放成功音 | 播放错误音 |
| 标签页闪烁 | 扩展面板开关 + 标签页未聚焦 | 标题闪【新消息！】 | 标题闪【生成失败！】 |
| 桌面通知 | 扩展面板开关 + 标签页未聚焦 + 浏览器授权 | 5 秒自动关 | 10 秒自动关 |

同一秒内多条错误只提示一次（上游断流时常连发多条错误，不会轰炸你）。

## 致谢

- [RaphllA/vertin-tips](https://github.com/RaphllA/vertin-tips) —— 本项目的前身，Doro 图标与全套音效来自原仓库

## License

MIT（见 [LICENSE](LICENSE)），衍生自 RaphllA/vertin-tips。

---

# English

SillyTavern extension: get notified when an AI reply finishes — or fails — via three fully independent channels: **sound, tab flashing, and desktop notifications**. Based on [RaphllA/vertin-tips](https://github.com/RaphllA/vertin-tips) (MIT).

Highlights: symmetric success/error alerts (the original only flashed on success), channels work independently (visual alerts keep working when sound is muted or blocked), generation-related API errors stay on screen until dismissed, and manual stops are silent. 33 bundled sounds, custom uploads via IndexedDB, zero network requests.

```bash
cd SillyTavern/public/scripts/extensions/third-party
git clone https://github.com/ra1nbow2000/st-reply-notifier
```

Hard-refresh (Ctrl+Shift+R) all open SillyTavern tabs after installation.
