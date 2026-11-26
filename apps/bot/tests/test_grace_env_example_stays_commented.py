"""Grace-пример документирует значения и новый приоритет настроек.

Значения в .env задают fallback; сохранённые в system_settings значения из админки
должны применяться поверх них. Комментарии в примере сверяются с программными
дефолтами, чтобы не документировать устаревшую конфигурацию.
"""

import re
from pathlib import Path

from app.config import Settings


ENV_EXAMPLE = Path(__file__).resolve().parents[1] / '.env.example'

BOOL_TEXT = {True: 'true', False: 'false'}


def _grace_lines() -> list[str]:
    return [line.strip() for line in ENV_EXAMPLE.read_text(encoding='utf-8').splitlines() if 'GRACE_ACCESS_' in line]


def test_grace_example_documents_database_precedence():
    contents = ENV_EXAMPLE.read_text(encoding='utf-8')
    assert 'сохранённое в админке' in contents
    assert 'приоритет' in contents



def test_commented_values_match_the_code_defaults():
    documented: dict[str, str] = {}
    for line in _grace_lines():
        match = re.match(r'^#\s*(GRACE_ACCESS_[A-Z_]+)=(.*)$', line)
        if match:
            documented[match.group(1)] = match.group(2).strip()

    assert documented, 'Блок grace исчез из .env.example — обновите тест вместе с ним'

    fields = Settings.model_fields
    for key, shown in documented.items():
        default = fields[key].default
        expected = BOOL_TEXT[default] if isinstance(default, bool) else str(default)
        assert shown == expected, f'{key}: в примере {shown!r}, в коде {expected!r}'
