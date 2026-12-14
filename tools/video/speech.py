"""Pronunciation rules for the selected Mandarin voice. Preserve the written subtitles."""

import re

RATE = 24000
GLOSSARY = {
    "⌘": "Command",
    "GPT-5": "GPT 五",
    "GPT-4": "GPT 四",
    "ChatGPT": "Chat GPT",
    "Node.js": "Node JS",
    "Next.js": "Next JS",
    "SpaceXSI": "Space X S I",
    "OpenAI": "Open AI",
    "OAuth": "O Auth",
    "Q&A": "问答",
    "CI/CD": "C I 和 C D",
    "PRD": "P R D",
    "Ctrl": "Control",
    "Cmd": "Command",
    "e.g.": "比如",
    "SaaS": "萨斯",
    "README.md": "Read me 点 M D",
    "AGENTS.md": "Agents 点 M D",
    ".mdc": "点 M D C",
    ".md": "点 M D",
    "Tailwind V6": "Tailwind 六",
    "Tailwind V4": "Tailwind 四",
    "Tailwind V3": "Tailwind 三",
    "Claude 4 Sonnet": "Claude 四 Sonnet",
    "GPT Five": "GPT 五",
    "SCIM": "斯金",
}


def pronounce(s):
    s = s.strip()
    for src, rep in GLOSSARY.items():
        if src in s:
            s = s.replace(src, rep)
    s = re.sub(r"(?i)(?<![a-z])v(\d+)\b", r"版本\1", s)
    s = s.replace(chr(96), "").replace("“", "").replace("”", "").replace("「", "").replace("」", "")
    s = re.sub(r"[(（]([^）)]+)[）)]", r"，\1，", s)
    s = re.sub("([。？！])[,，]+", r"\1", s)
    s = re.sub("([，、。？！]) +", r"\1", s)
    s = re.sub(r"\s+", " ", s)
    s = s.strip(" ，、：；…—-,")
    if not s:
        return ""
    if s[-1] not in "。？！?!.":
        s += "。"
    return s


def syllables(s):
    # Only for grouping/triage. Actual audio length drives the final placement.
    c = len(re.findall("[\u3400-\u9fff]", s))
    c += sum(
        max(1, len(x) if x.isupper() and len(x) <= 4 else round(len(x) / 2.9))
        for x in re.findall("[a-zA-Z]+", s)
    )
    c += sum(len(x) for x in re.findall("[0-9]+", s))
    return max(1, c)
