"""Convert local Mandarin lesson blocks into a reviewable speech script."""
import argparse
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "video"))
from speech import pronounce


def sentence(s):
    s = s.strip()
    if not s or s[-1] in '。！？，、；：.!?':
        return s
    return s + '。'


def words(node):
    if isinstance(node, str):
        return node
    tag, a, children = node
    if tag in ('img', 'gb-file'):
        return ''
    if tag == 'br':
        return '，'
    if tag == 'svg':
        return sentence(''.join(words(t) for t in children if t[0] == 'desc'))
    if tag == 'tr':
        return sentence('，'.join(words(t) for t in children))
    text = ''.join(words(t) for t in children)
    if tag == 'gb-user':
        return '例如，你可以这样说，' + sentence(text)
    if tag == 'gb-agent':
        return '智能体的回答是，' + sentence(text)
    if tag in ('p', 'h2', 'h3', 'h4', 'li', 'figcaption', 'blockquote'):
        return sentence(text)
    return text


def narration(nodes):
    s = ''.join(map(words, nodes))
    for key, value in (
        ('One Grok Build 插件', '一个 Grok Build 插件'),
        ('@-引用', '艾特引用'), ('@', ' 艾特 '), ('→', '，然后'), ('…', '，'),
        ('~/', '主目录下的 '), ('.cursor/', '点 Cursor 目录 '),
        ('/rename-chat', '斜杠 rename chat'), ('/multi-model-review', '斜杠 multi model review'),
        ('/multitask', '斜杠 multitask'), ('/multi', '斜杠 multi'),
        ('SKILL.md', 'Skill 点 M D'), ('.tsx', '点 T S X'), ('.ts', '点 T S'),
        ('description: Add Vitest coverage for a changed file, matching the patterns in tests/. Use when adding or editing tests.',
         'description，为改动的文件添加 Vitest 测试，遵循测试目录中的现有写法。添加或编辑测试时使用。'),
        ('alwaysApply: false', 'always Apply 设为 false'),
        ('CI/CD', 'C I 和 C D'), (' + ', '加上'), ('&', ' 和 '),
    ):
        s = s.replace(key, value)
    s = re.sub(r'([a-z])([A-Z])', r'\1 \2', s)
    s = re.sub(r'(?<=[a-zA-Z0-9])[-_/](?=[a-zA-Z])', ' ', s)
    s = re.sub(r'[\[\]<>【】{}“”‘’"\x60*#|]', ' ', s)
    s = re.sub(r'\(\)', '', s)
    s = re.sub(r'\s*/\s*', ' 斜杠 ', s)
    s = re.sub(r'^[，、。]+|(?<=[，。：；！？])[，、：]+', '', s)
    s = re.sub('，+。', '。', s)
    return pronounce(s)


def split(text, maximum=168):
    parts = []
    while len(text) > maximum:
        minimum = min(86, len(text) // 2)
        upper = min(maximum, len(text) - 46)
        for stops in ('。！？?!', '，；：', '、 '):
            cut = max(text.rfind(mark, minimum, upper) for mark in stops)
            if cut >= 0:
                break
        if cut < 0:
            raise ValueError('Review sentence boundary')
        parts.append(text[:cut+1].strip())
        text = text[cut+1:]
    if text.strip():
        parts.append(text.strip())
    return parts


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("input", type=Path, help="JSON array of strings or lesson blocks")
    args = parser.parse_args()
    nodes = json.loads(args.input.read_text(encoding="utf-8"))
    if not isinstance(nodes, list):
        parser.error("Expected a JSON array of strings or lesson blocks.")
    chunks = split(narration(nodes))
    if not chunks:
        parser.error("No readable text. Add a paragraph to the input.")
    print(json.dumps(chunks, ensure_ascii=False, indent=2))
