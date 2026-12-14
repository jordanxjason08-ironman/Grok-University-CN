# Bilingual MP4 · 双语视频制作

Turn an English MP4, reviewed cues and local Mandarin recordings into one MP4 with selectable audio and subtitles. The course project used Jianying for Mandarin speech. This offline tool accepts any matching recordings. Supply your own transcription, translation and speech. No model, account or API key is needed.

把英文原片、校对后的双语字幕和中文录音合成一个可以切换音轨和字幕的 MP4。课程制作使用剪映合成中文语音。这个离线工具接受符合格式的任意录音。转写、翻译和录音由你提供，无需模型、账号或密钥。

## Setup · 环境

From the repository root, use Python 3.12 and install FFmpeg with ffprobe and libx264. The test generates its own three-second clip and tones.

从仓库根目录执行以下命令。请先安装 Python 3.12 和包含 ffprobe、libx264 的 FFmpeg。测试会自动生成三秒画面和测试音。

```sh
python3.12 -m venv .venv
. .venv/bin/activate
python -m pip install -r tools/video/requirements.txt
python tools/video/test_dub.py
```

## One line of dialogue · 试配一句话

Place `source.mp4`, `take.wav` and `cues.json` together. Use a zero-based MP4 with H.264 video and AAC English audio as the first streams of their kind. Record “欢迎回来。” in a one-second mono 24 kHz WAV. Save this array as UTF-8 `cues.json`.

把 `source.mp4`、`take.wav` 和 `cues.json` 放到一起。视频时间轴从零开始，首条视频流用 H.264，首条音轨用 AAC 英语原声。将“欢迎回来。”录成约一秒的 24 kHz 单声道 WAV。将以下内容保存为 UTF-8 编码的 `cues.json`。

```json
[
  {"start": 0.1, "end": 1.5, "en": "Welcome back.", "zh": "欢迎回来。", "take": "take.wav"}
]
```

```sh
python tools/video/dub.py source.mp4 cues.json bilingual.mp4
```

Use ordered, non-overlapping intervals in seconds, within the clip. Each interval and WAV must last at least 100 ms. Keep recordings under the JSON directory. Choose a new output file in an existing folder that supports hard links.

时间以秒为单位，按顺序排列，不能重叠或超出视频范围。每个区间及每段录音至少长 100 毫秒。录音路径相对于 JSON 所在目录，不能越出该目录。输出文件须为新文件，所在目录需已存在并支持硬链接。

The solver adjusts pauses and speech timing across the clip. If a take needs more than 1.30× speed, shorten the line and record it again. The tool normalizes loudness, aligns Mandarin captions to the new audio and checks the original video and English packets and timestamps before saving. The Mandarin track contains voice only. Use a player with audio and subtitle selection to review the result.

工具会统一响度，结合全片停顿安排语音时间，并让中文字幕跟随配音。某句需要超过 1.30 倍速时，请精简译文并重录。保存前会核对原画和英语原声的数据包及时间戳。普通话音轨只含人声。请用支持切换音轨与字幕的播放器复核成片。
