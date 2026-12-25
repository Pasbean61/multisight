# MultiSight

借几位思想者的眼睛看问题：把一个问题摆上桌，让几个 AI 视角各自回答、互相接话。原生 Mac App。

*A native Mac chat app that lets several AI "perspectives", each built from public material on one person, answer the same question. [English below](#english).*

![MultiSight 圆桌](docs/screenshot.png)

> **请先读这一条。** 这里的回答全部由 AI 生成，依据的是公开资料，**不是** Elon Musk、Charlie Munger、Warren Buffett 本人说过的话，也不代表他们的观点。本项目与他们及其公司、家属没有任何关系，也没有得到授权或认可。不要把输出当作本人言论引用或传播。内容不构成投资建议。

## 功能

- **圆桌**：同一个问题，几位轮流回答，后面的人会回应前面的人。也可以只跟一位单独聊。
- **人物就是文件夹**：每个人是一份思维方式（`SKILL.md`）、一份带出处的人物档案（`references/`）和一张头像。加人只需加文件夹，不用改代码，也不用重新编译。
- **联网**：可以让他们先查当天的新闻再回答。
- **近况同步**：在世的人物会定期同步最新公开动向，每条带日期和来源，存在本机，随时可查。
- 流式输出、深度思考开关、浅色和深色模式，历史对话存在本机。

## 编译和使用

需要 macOS 14+、Xcode 命令行工具（`xcode-select --install`），以及一个自己的 [Anthropic API Key](https://console.anthropic.com/settings/keys)（按用量付费）。

```bash
./build.sh                  # 生成 dist/MultiSight.app（Apple 芯片 + Intel）
./build.sh ~/Applications   # 或者直接装到指定文件夹
```

打开后按提示粘贴 Key。模型写在 `main.swift` 开头的 `modelID`，可以换成你的账户能用的型号。

近况同步默认开启，每 6 小时一次，会用到联网搜索并产生费用；不需要就在设置里关掉。

## 加一位人物

新建 `~/Library/Application Support/MultiSight/skills/ask-<名字>/`，放进：

| 文件 | 说明 |
|---|---|
| `persona.json` | 必需。名字、一句话介绍、示例问题、颜色；`live: true` 表示在世、需要同步近况 |
| `SKILL.md` | 必需。这个人怎么想、怎么说、怎么回答 |
| `references/dossier.md` | 可选。人物档案：经历、立场，最好写明出处 |
| `avatar.png` | 可选。方形头像 |

重新打开 App 就会出现。照着 `skills/` 里现有的三位改最快。请只用公开资料，不要用它模仿身边的普通人。

## 隐私

- 没有服务器，没有统计。对话只发给 `api.anthropic.com`。
- Key 存在 macOS 登录钥匙串的 `multisight-api-key` 里。如果没有，App 会尝试读取名为 `claude-code-extra-key` 的钥匙串项目，方便已经在本机存过 Key 的人；不想要这个行为，把 `main.swift` 里的 `sharedKeyItem` 改成别的名字即可。
- 对话和近况记录存在 `~/Library/Application Support/MultiSight/`。

## 代码结构

```
main.swift      窗口、钥匙串、调用 API、流式输出、近况同步
web/            界面；dev-mock.js 只在浏览器里调试时用，不会打包进 App
skills/         三位人物；sources.md 是资料出处
build.sh        编译、签名、安装
```

想在浏览器里调界面：在项目根目录运行 `python3 -m http.server`，打开 `/web/index.html`。

## English

MultiSight is a small AppKit + WKWebView app. Ask one question and several AI perspectives answer in turn and react to each other, or talk to one of them alone. Each perspective is a folder of plain files (how they think, a sourced dossier, an avatar), so adding one needs no code. The interface and the bundled perspectives are in Chinese.

**All answers are AI-generated from public material. They are not statements by Elon Musk, Charlie Munger or Warren Buffett, who have no connection to this project and have not endorsed it. Do not quote the output as their words. Nothing here is investment advice.**

Build with `./build.sh` (macOS 14+, Xcode command line tools). You need your own Anthropic API key, which is kept in the login Keychain. Background sync for living people runs every six hours and uses paid web search; it can be turned off in Settings.

## 许可 / Licence

代码采用 [MIT](LICENSE) 许可。人物档案里引用的原话，权利归原作者和原出处；人物的姓名和肖像不在本许可范围内。

The code is MIT-licensed. Quotations in the dossiers belong to their original authors and publishers, and the licence does not cover anyone's name or likeness.
