# Grok University CN · Grok 大学中文版

[简体中文](README.zh-CN.md) · **English**　|　[中文站](https://grok.51winwin.com/) · [Learn in English](https://grok.51winwin.com/en/) · [Lesson index / 课节索引](docs/CATALOG.md)

Learn **AI Fluency, Grok Bot and Grok Build** in Mandarin or English for free. This independent project includes the bilingual learning site and the tools I used to dub the lessons.

[在 Grok University 中文站听普通话配音、看中英字幕、做课后自测。](https://grok.51winwin.com/catalog)

## I taught Grok University to speak Mandarin. 🔊

I used AI to dub over **11 hours of English lessons into Mandarin**. Switch audio mid-sentence and the lesson picks up right where you left off.

[![A learner switches from the original English to Mandarin audio in Tools in a loop. Open the 15-second demo with sound.](docs/demo/preview.webp)](https://github.com/jordanxjason08-ironman/Grok-University-CN/raw/refs/heads/main/docs/demo/demo.mp4)

**[15-second demo with sound](https://github.com/jordanxjason08-ironman/Grok-University-CN/raw/refs/heads/main/docs/demo/demo.mp4)** · [English captions](docs/demo/demo.en.vtt) · [中文字幕](docs/demo/demo.zh-CN.vtt)

Try it yourself in [Tools in a loop](https://grok.51winwin.com/en/learn/ai-foundations/tools-in-a-loop). Press play, then change **Audio** from **Original English** to **Chinese**. The edited demo above makes the switch at 4.75 seconds.

## Why I built this

I'm [Jason Wang](https://x.com/Jasonjordanxxx), an AI native born in 2008. Some learners in mainland China have trouble reaching Grok University. Even when the video loads, following a coding demo while reading subtitles means constantly looking away from the code.

I wanted to hear the explanation in Mandarin while watching the instructor work. So I built a free, independent learning site and shared the code and dubbing tools here.

## What you can learn

Explore [AI Fluency, Grok Bot and Grok Build](https://grok.51winwin.com/en/catalog) through 6 self-paced courses, 12 recorded webinars and 4 articles. Each of the 101 lesson pages in the Chinese edition opens with a short summary written for this site.

- Switch audio and captions independently. Read along in English or Chinese, or listen to bilingual narrations for 55 lessons and one article.
- Try 5 practice quizzes and 4 study guides written for this site. You can watch, read and practice without an account.
- Sign in to pick up on your phone where you left off on your computer.

## Try a lesson

| What do you want to do? | Start here | More lessons |
| --- | --- | --- |
| Check a function an AI suggested against the library docs | [Spotting hallucinations](https://grok.51winwin.com/en/learn/ai-foundations/spotting-hallucinations) | [AI Fluency](docs/CATALOG.md#ai-fluency) |
| Save the steps you use to draft a weekly report | [Turn a workflow into a skill](https://grok.51winwin.com/en/learn/introduction-to-grok-bot/turn-a-workflow-into-a-skill) | [Grok Bot](docs/CATALOG.md#grok-bot) |
| Run a familiar project with a coding agent | [Open a codebase you know in Grok Build](https://grok.51winwin.com/en/learn/getting-started-with-grok-build/open-a-codebase-you-know-in-grok-build) | [Grok Build](docs/CATALOG.md#grok-build) |

## Common questions

**Where should I start?** Pick a task in [Learning paths](https://grok.51winwin.com/en/learning-paths), such as checking an AI answer or fixing a bug. Each path pairs lessons with an exercise. The [glossary](https://grok.51winwin.com/en/glossary) links terms like “context window” and “MCP” to examples.

**Can I hear Mandarin and read English?** Yes. Under the video, set **Audio** to **Chinese** and **Captions** to **English**. On lessons with separate narration, use **Listen** to choose a language.

**Can I check my answers without signing in?** Yes. Submit the [AI Foundations quiz](https://grok.51winwin.com/en/learn/ai-foundations/quiz) to see an explanation for each answer. Sign in before taking the quiz to save your best score.

The [full FAQ](https://grok.51winwin.com/en/faq) covers session notes, discussions and switching devices.

## Learning community

Each lesson has a discussion below the video or text. Sign in and select **Discussion** to jump there.

- **Chat** lets you leave a comment, share what you tried or compare notes with other learners.
- **Q&A** keeps each question and its answers together. Ask about a step you missed or help someone else work through it.

Only signed-in learners can see the discussion. You can also like the course or withdraw your own posts.

## How the dubbing works

A Mandarin sentence can run longer than the English it replaces. I kept the video on its original timeline and adjusted the pauses and pace of the Mandarin speech to fit the action on screen.

I used existing captions or Whisper transcripts, checked the translations against the lessons, then synthesized **3,726 Mandarin segments** with Jianying. FFmpeg combined the tracks. The checks compared the original video and English audio packets and timestamps with the bilingual masters.

The default playlist runs **11 h 43 min** across 25 videos with speech and 2 silent demos. It counts the full Q&A for session 21 once.

| Build something with the tools | What you supply |
| --- | --- |
| [Make a bilingual MP4](tools/video/README.md) | An English video, reviewed bilingual cues and Mandarin voice recordings |
| [Prepare a Mandarin narration script](tools/narration/README.md) | Lesson text in JSON. The script expands technical terms for speech and breaks the text into phrases. |

The tools run locally. Transcription, translation and voice synthesis are separate steps.

## Run the site locally

The site uses React, Vite, Node.js 24 and SQLite. Install Node.js 24 and npm, then run these commands.

```sh
git clone https://github.com/jordanxjason08-ironman/Grok-University-CN.git
cd Grok-University-CN
npm ci
npm run dev
```

Open the local site in [Chinese](http://127.0.0.1:4189/) or [English](http://127.0.0.1:4189/en/). To test and run a built copy, stop the dev server first.

```sh
npm test
npm run build
npm start
```

The checkout includes the bilingual lessons, illustrations, quizzes, discussion code and demo. Full course videos and narrations are hosted separately. Without a matching local media archive, playback links open the same lesson in the same language on the [live site](https://grok.51winwin.com/en/). Local accounts and progress stay in a separate SQLite database.

Chinese pages use unprefixed paths. English pages start with `/en/`. The build generates a [sitemap](https://grok.51winwin.com/sitemap.xml) that pairs each of the 127 public pages with its translation and lists the last modification date for each URL. It excludes accounts, APIs and direct media links.

See [configuration](.env.example) for matching local media archives. If you host your own copy, update the canonical origin in [pages.mjs](tools/seo/pages.mjs) and review the media links in [reader.jsx](site/src/reader.jsx).

If you change the curriculum, run `node tools/catalog.mjs` to refresh the [bilingual index](docs/CATALOG.md). The test suite checks that the index matches the published course list.

## How to cite this project

- **Software.** Use [CITATION.cff](CITATION.cff) to credit Jason Wang for *Grok University CN*. Include the commit you used when reporting a result.
- **Course content.** Follow the Source link in the [lesson index](docs/CATALOG.md) to cite the original instructor or course. For example, [Spotting hallucinations](https://learn.grok.com/learn/course/ai-foundations/topics/spotting-hallucinations) is the original lesson. The [Mandarin version and Chinese takeaways](https://grok.51winwin.com/learn/ai-foundations/spotting-hallucinations) are from this project.

The [repository source guide](llms.txt) links to the course catalog, project materials and software documentation. The [website index](https://grok.51winwin.com/llms.txt) lists the learning resources in Chinese.

## Thanks to the original team

Thank you to Elon Musk, [Agrim Singh](https://x.com/agrimsingh) and the [SpaceXSI](https://x.com/SpaceXSI) team for making [Grok University](https://learn.grok.com/) free. A special thank-you to the instructors, course designers and engineers whose lessons and demos made this project possible.

This is an independent, non-commercial project. It has no official affiliation and issues no Grok credentials. My original code is licensed under the [Apache License, Version 2.0](LICENSE). [Course materials, translations, images, demo and third-party assets](NOTICE.md) are outside that license.

Found a mistranslation or a timing issue? [Open an issue](https://github.com/jordanxjason08-ironman/Grok-University-CN/issues/new) with the lesson link, timestamp and suggested wording.

_P.S. Hey Elon, is the China campus still looking for a president? 😂_
