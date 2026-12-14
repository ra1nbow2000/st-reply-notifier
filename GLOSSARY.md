# GLOSSARY

本插件的领域术语。只放概念定义，不放实现细节。

## 通道（Channel）

提示的独立传播路径。本插件有三条：**提示音**、**标签页闪烁**、**桌面通知**。通道之间完全独立——任何一条通道失效（含被环境禁用）不影响其余通道。这是插件的核心不变式：无声场景下视觉与通知照常工作。

## 触发原因（Reason）

一次提示的语义起因，只有两个值：**成功**（success，AI 回复完成）与 **失败**（error，生成出错）。所有通道只认这两个语义；成功与失败对称触发。

## 设置存取口（Settings Access）

`settings.js` 暴露的读写面。读写全部穿透 ST 的 `extension_settings` 槽位现取现写——调用方不持有设置对象引用。写入（`setSetting`）内嵌防抖保存；读取（`getSetting`）缺键时兜默认值。

## 槽位（Slot）

ST `extension_settings` 容器中本扩展所占的键位（`extension_settings['st-reply-notifier']`）。宿主可能替换槽位对象——存取口的存在使这件事对调用方不可见。

## 音效值（Sound Value）

设置中音效字段的取值，三态语法：`''`（无）、`文件名`（内置音效）、`idb:<uuid>`（IndexedDB 自定义音效）。该语法的构造与解析归音频层所有。

## 生成状态机（Generation Tracker）

跟踪一次 AI 生成生命周期的状态机：进行中、是否发生过错误、最近错误时间。事件源（ST 的 STARTED/STOPPED/ENDED）驱动状态转移；失败检测（fetch/toastr 拦截）通过 `reportError` 上报。

## 失败检测（Failure Detection）

通过拦截 `window.fetch`（HTTP 4xx/5xx 与网络异常）与 `toastr.error`（错误关键词）识别生成失败的机制。同一秒内的多条错误报告只触发一次提示（去重）。

## 迁移（Migration）

从上游 vertin-tips 升级到本插件时的一次性搬迁：设置键值并入新槽位、IndexedDB 自定义音效全量复制。完成后删除旧键并立即落盘。

## 聚焦门槛（Focus Gate）

闪烁与桌面通知通道的触发前置条件：标签页未聚焦时才触发（人不在页面才需要提醒）。通道测试路径绕过此门槛。
