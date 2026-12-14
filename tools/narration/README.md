# Mandarin narration scripts · 中文朗读稿

Prepare Mandarin text for recording or text-to-speech. The script reads UTF-8 JSON containing strings or nested lesson blocks of the form `[tag, attributes, children]`. It expands technical names with the [pronunciation glossary](../video/speech.py) and splits at punctuation. Review the output before recording.

把中文正文整理成适合录音或语音合成的短段落。输入为 UTF-8 JSON 数组，元素可以是字符串，也可以是 `[标签, 属性, 子节点]` 形式的嵌套课文。脚本使用[发音词典](../video/speech.py)改写技术名词，再按标点分段。录音前请复核读法。

Run from the repository root with Python 3.12. Only the standard library is required. The course project used Jianying for speech synthesis. This script works offline and outputs a JSON array of text.

在仓库根目录使用 Python 3.12 运行，仅依赖标准库。课程制作使用剪映合成语音。这个脚本离线运行，输出为文本段落组成的 JSON 数组。

```sh
printf '%s\n' '["示范。", ["p", {}, ["用 Node.js 读取 README.md。"]]]' > lesson.json
python3.12 tools/narration/prepare.py lesson.json
```

```json
[
  "示范。用 Node JS 读取 Read me 点 M D。"
]
```

If a long sentence fails to split, add punctuation to the source. For timed audio and subtitles, see [Bilingual MP4](../video/README.md).

如果长句无法切分，请给原稿补上标点。配音与字幕对齐见[双语视频制作](../video/README.md)。
