# st-reply-notifier

SillyTavern 第三方扩展。原生 ESM，零构建链：浏览器直接加载 `index.js`，其余模块在 `src/`。

## 改完必跑

```
npm install                            # 首次克隆，或 package-lock.json 变动后
npm test                               # 约 0.2 秒，含启动冒烟测试
npm run lint
git config core.hooksPath .githooks    # 每个克隆执行一次，之后提交前自动跑上面两条
```

CI（`.github/workflows/ci.yml`）跑的是同样两条命令。

## 发布

改代码 → 本地测试通过 → push 到 main → 等 CI 绿 → 打 tag → `gh release create`。

用户在酒馆的「扩展」面板里安装和更新；服务器上的扩展目录是什么样，由面板操作决定。

## 入口的引用路径

扩展部署在 `public/scripts/extensions/third-party/<仓库名>/`，所以 `index.js` 里：

- 酒馆主脚本在 public 根：`'../../../../script.js'`
- 酒馆 `extensions.js` 在 public/scripts：`'../../../extensions.js'`
- 仓库内模块在 `src/`：`'./src/xxx.js'`

`test/import-chain.test.js` 按字面量锁着宿主这两条，`test/boot-smoke.test.js` 会按这个目录结构真的把入口加载一遍。v2.0.0 就是这里写错一级，发出去的版本加载不了。

入口新引用酒馆宿主的东西时，先到酒馆源码里核对它确实导出这个名字，再加进 `test/boot-smoke.test.js` 顶部的宿主桩。
