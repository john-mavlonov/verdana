"""Best-effort operator help extracted from the shipped configuration documentation."""

from __future__ import annotations

import re
from functools import lru_cache
from pathlib import Path


_SETTING_LINE = re.compile(r'^\s*(?:#\s*)?([A-Z][A-Z0-9_]*)\s*=')
_FIELD_LINE = re.compile(r'^    ([A-Z][A-Z0-9_]*)\s*:\s*[^#]+?(?:\s+#\s*(.*))?$')
_SECTION_LINE = re.compile(r'^=+.*=+$')


def _meaningful_comments(lines: list[str]) -> dict[str, str]:
    descriptions: list[str] = []
    formats: list[str] = []
    examples: list[str] = []
    warnings: list[str] = []

    for raw in lines:
        text = raw.strip().lstrip('#').strip()
        if not text or _SECTION_LINE.fullmatch(text):
            continue
        lowered = text.lower()
        if lowered.startswith(('пример:', 'example:')):
            examples.append(text.split(':', 1)[1].strip())
        elif lowered.startswith(('формат:', 'format:')):
            formats.append(text.split(':', 1)[1].strip())
        elif lowered.startswith(('важно:', 'warning:', '⚠️')):
            warnings.append(text.split(':', 1)[-1].strip() if ':' in text else text)
        else:
            descriptions.append(text)

    result = {
        'description': ' '.join(descriptions),
        'format': ' '.join(formats),
        'example': ' '.join(examples),
        'warning': ' '.join(warnings),
    }
    return {key: value[:1200] for key, value in result.items() if value}


@lru_cache(maxsize=1)
def _load_documentation() -> dict[str, dict[str, str]]:
    root = Path(__file__).resolve().parents[2]
    documentation: dict[str, dict[str, str]] = {}

    env_example = root / '.env.example'
    if env_example.is_file():
        comments: list[str] = []
        for line in env_example.read_text(encoding='utf-8').splitlines():
            match = _SETTING_LINE.match(line)
            if match:
                documentation[match.group(1)] = _meaningful_comments(comments)
                comments = []
            elif line.lstrip().startswith('#'):
                comments.append(line.lstrip())
            elif line.strip():
                comments = []
            else:
                comments.append('')

    config_source = root / 'app' / 'config.py'
    if config_source.is_file():
        lines = config_source.read_text(encoding='utf-8').splitlines()
        in_settings = False
        comments: list[str] = []
        for line in lines:
            if line.startswith('class Settings('):
                in_settings = True
                comments = []
                continue
            if in_settings and line.startswith(('class ', 'settings =')):
                break
            if not in_settings:
                continue
            match = _FIELD_LINE.match(line)
            if match:
                key = match.group(1)
                inline_comment = match.group(2)
                field_comments = [*comments, *([inline_comment] if inline_comment else [])]
                parsed = _meaningful_comments(field_comments)
                if parsed and not documentation.get(key, {}).get('description'):
                    existing = documentation.get(key, {})
                    documentation[key] = {**parsed, **existing}
                comments = []
            elif line.startswith('    #'):
                comments.append(line.strip())
            elif not line.strip():
                comments = []
            else:
                comments = []

    return documentation


def get_setting_documentation(key: str) -> dict[str, str]:
    """Return documented description, format, example and warning for a setting."""
    return dict(_load_documentation().get(key, {}))
