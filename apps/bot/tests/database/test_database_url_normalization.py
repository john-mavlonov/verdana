from urllib.parse import parse_qs, urlparse

import pytest

from app.config import Settings


def _settings_for_url(url: str) -> Settings:
    return Settings.model_construct(DATABASE_URL=url, DATABASE_MODE='auto')


@pytest.mark.parametrize(
    ('url', 'expected_scheme'),
    [
        ('postgres://user:pass@db.example.test/app', 'postgresql+asyncpg'),
        ('postgresql://user:pass@db.example.test/app', 'postgresql+asyncpg'),
        ('postgresql+asyncpg://user:pass@db.example.test/app', 'postgresql+asyncpg'),
    ],
)
def test_postgres_urls_use_asyncpg(url: str, expected_scheme: str) -> None:
    assert urlparse(_settings_for_url(url).get_database_url()).scheme == expected_scheme


def test_neon_ssl_options_are_normalized_for_asyncpg() -> None:
    url = (
        'postgresql://user:pass@db.example.test/app'
        '?sslmode=require&channel_binding=require'
    )

    normalized = _settings_for_url(url).get_database_url()
    query = parse_qs(urlparse(normalized).query)

    assert query == {'ssl': ['require']}
