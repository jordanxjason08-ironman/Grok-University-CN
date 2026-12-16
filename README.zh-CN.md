# Grok 大学中文版 · Grok University CN

**简体中文** · [English](README.md)　|　[开始学习](https://grok.51winwin.com/) · [英文站](https://grok.51winwin.com/en/) · [中英课节索引](docs/CATALOG.md)

[Grok University 中文站](https://grok.51winwin.com/catalog)是独立维护的免费学习站。你可以用中文学习 **AI 基础、Grok Bot 和 Grok Build**，也可以用仓库里的开源工具给自己的视频配音、加字幕。

## 我让 Grok 大学说起了中文。🔊

我用 AI 给 **11 个多小时的英文课程配上了普通话**。视频看到一半，也可以随时切回英语原声，从同一秒接着看。

[![在《循环使用工具》一课中从英语原声切换到普通话配音。点击打开 15 秒有声演示。](docs/demo/preview.webp)](https://github.com/jordanxjason08-ironman/Grok-University-CN/raw/refs/heads/main/docs/demo/demo.mp4)

**[15 秒有声演示](https://github.com/jordanxjason08-ironman/Grok-University-CN/raw/refs/heads/main/docs/demo/demo.mp4)** · [中文字幕](docs/demo/demo.zh-CN.vtt) · [English captions](docs/demo/demo.en.vtt)

想自己试一下？打开[《循环使用工具》](https://grok.51winwin.com/learn/ai-foundations/tools-in-a-loop)，播放后点「配音」，就能在「中文」和「英文原声」之间切换。15 秒短片经过剪辑，第 4.75 秒切到中文。

## 为什么做这个项目

我是 [Jason Wang](https://x.com/Jasonjordanxxx)，一个 2008 年出生的 AI 原住民。国内有些同学打不开 Grok 大学。即使能打开，跟着老师写代码时，眼睛也得在字幕和代码之间来回跑。

我想让大家盯着屏幕上的操作，耳朵就能听懂老师在讲什么。于是我做了这个免费的独立中文站，也把建站和配音用到的代码分享出来。

## 能学到什么

[课程目录](https://grok.51winwin.com/catalog)涵盖 AI 基础能力、Grok Bot 和 Grok Build，共有 6 门自学课、12 场讲座回放和 4 篇文章。中文版的 101 个课节页都在开头列出本站整理的「本节要点」。

- 配音和字幕可以分开选。想看英文术语，可以听中文、开英文字幕。55 节课和 1 篇文章还提供中英文朗读。
- 我为中文站补充了 5 套自测和 4 份导读。看课、阅读和做题都不用注册。
- 登录后，电脑上没看完的课，拿起手机就能接着看。

## 从一件想做的事开始

| 想做什么 | 推荐课节 | 同主题课程 |
| --- | --- | --- |
| 查证 AI 推荐的函数是否存在 | [识别模型幻觉](https://grok.51winwin.com/learn/ai-foundations/spotting-hallucinations) | [AI 基础能力](docs/CATALOG.md#ai-fluency) |
| 把每周写周报的步骤保存下来 | [将工作流整理成技能](https://grok.51winwin.com/learn/introduction-to-grok-bot/turn-a-workflow-into-a-skill) | [Grok Bot](docs/CATALOG.md#grok-bot) |
| 让编程智能体在本地跑起项目 | [在 Grok Build 中打开熟悉的代码库](https://grok.51winwin.com/learn/getting-started-with-grok-build/open-a-codebase-you-know-in-grok-build) | [Grok Build](docs/CATALOG.md#grok-build) |

## 常见问题

**先学哪一节？** 打开[学习路线](https://grok.51winwin.com/learning-paths)，挑一件想做的事，比如核查一条 AI 回答或修复一个程序错误。每条路线都配了练习。遇到「上下文窗口」或「MCP」这样的词，可以从[术语表](https://grok.51winwin.com/glossary)跳到对应课节看例子。

**能听中文、看英文字幕吗？** 可以。在视频下方把「配音」设为「中文」，把「字幕」设为「英文」。有独立音频的课节，在「听讲解」里选语言。

**不登录能看自测解析吗？** 可以。做完 [AI 基础自测](https://grok.51winwin.com/learn/ai-foundations/quiz)后提交，就能逐题查看解析。想保存最高分，请在答题前登录。

查找讲座笔记、参与讨论和跨设备续学的方法，见[完整问答](https://grok.51winwin.com/faq)。

## 学习社区

每节课的视频或图文下方都有讨论区。登录后，点页面顶部的「本节讨论」就能直接跳过去。

- **同课聊天**里可以发表评论，分享你试过的方法，和同学交流学习心得。
- **问答**里可以针对没看懂的步骤提问，也可以回答同学的问题。每个问题和对应的回答会放在一起，方便回看。

讨论内容仅登录学员可见。你还可以给整门课点赞，或撤回自己的发言。

## 怎么让中文跟上画面

同一句话，换成中文可能要多说两秒。为了让老师点下按钮时，你刚好听到这一步的讲解，我保留了原视频的时间轴，再逐段调整中文配音的停顿和语速。

我优先使用原字幕，缺字幕时用 Whisper 转写，对着课程画面校订译文，再用剪映「阳光少年」合成 **3,726 段普通话配音**。用 FFmpeg 合成双语母版后，我核对了原画、英语原声的数据包和时间戳。

默认播放列表总长 **11 小时 43 分钟**，包括 25 个有声视频和 2 段无声演示。第 21 讲只计入带完整问答的版本。

| 你可以用这些工具做什么 | 需要准备什么 |
| --- | --- |
| [制作双音轨、双字幕 MP4](tools/video/README.md) | 英文原片、校对过的双语字幕和中文录音 |
| [整理中文朗读稿](tools/narration/README.md) | JSON 格式的课文。脚本会处理技术名词的读法并按标点分段。 |

这两套工具都在本地运行。语音转写、翻译和语音合成需要另外完成。

## 在本地运行

网站使用 React、Vite、Node.js 24 和 SQLite。安装 Node.js 24 和 npm 后，执行以下命令。

```sh
git clone https://github.com/jordanxjason08-ironman/Grok-University-CN.git
cd Grok-University-CN
npm ci
npm run dev
```

打开本地课程站的[中文版](http://127.0.0.1:4189/)或[英文版](http://127.0.0.1:4189/en/)。如需运行测试并预览构建版本，先停止开发服务，再执行以下命令。

```sh
npm test
npm run build
npm start
```

仓库包含中英文图文、插图、自测、讨论功能源码和演示短片，不含完整课程视频和讲解音频。未配置匹配的本地媒体库时，播放链接会打开[线上站点](https://grok.51winwin.com/)同一语言的对应课节。本地账号和进度保存在独立的 SQLite 数据库里。

中文页面的网址不带语言前缀，英文页面以 `/en/` 开头。构建时会生成[站点地图](https://grok.51winwin.com/sitemap.xml)，列出 127 组公开页面的中英文网址和各自的更新日期，排除账号页面、接口和音视频直链。

已有匹配的媒体库时，可参考[配置示例](.env.example)。如果另行部署，请调整 [pages.mjs](tools/seo/pages.mjs) 中的规范域名，并检查 [reader.jsx](site/src/reader.jsx) 的音视频链接。

调整课程目录后，运行 `node tools/catalog.mjs` 更新[中英课节索引](docs/CATALOG.md)。`npm test` 会核对索引与正式课程清单是否一致。

## 怎么引用代码和课程

- **引用软件**时，按 [CITATION.cff](CITATION.cff) 标注作者 Jason Wang 和项目名 Grok University CN。需要复现实验时，附上使用的提交号。
- **引用课程**时，从[中英课节索引](docs/CATALOG.md)找到对应的原站链接。例如，原课引用 Grok University 的 [Spotting hallucinations](https://learn.grok.com/learn/course/ai-foundations/topics/spotting-hallucinations)，普通话配音和「本节要点」引用中文站的[《识别模型幻觉》](https://grok.51winwin.com/learn/ai-foundations/spotting-hallucinations)。

[仓库资料索引](llms.txt)列出课程来源、本站补充内容和软件文档。[网站资料索引](https://grok.51winwin.com/llms.txt)按课程列出中文链接与摘要。

## 致谢

感谢 Elon Musk、[Agrim Singh](https://x.com/agrimsingh) 和 [SpaceXSI](https://x.com/SpaceXSI) 团队免费开放 [Grok University](https://learn.grok.com/) 的课程。特别感谢每一位讲师、课程设计者和工程师。你们把工具怎么用、为什么这么用，一步一步演示给了大家。

这是独立维护的非营利项目，与官方没有隶属关系，也不颁发 Grok 官方证书。我的原创代码采用 [Apache 许可证 2.0](LICENSE)。[课程、译文、插图、演示视频和第三方素材](NOTICE.md)不在这份许可范围内。

听到念错的术语，或者发现配音没对上画面？欢迎[提交 Issue](https://github.com/jordanxjason08-ironman/Grok-University-CN/issues/new)，附上课节链接、时间点和建议改法。

_P.S. Elon，中国校区还缺个校长吗？😂_
