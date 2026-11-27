from pathlib import Path

import pytest

from app.services.payment_icon_service import (
    MAX_PAYMENT_ICON_BYTES,
    sanitize_payment_icon_svg,
    save_payment_icon_svg,
)


def test_sanitizer_keeps_vector_shapes_and_removes_active_content() -> None:
    source = b"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" onload="alert(1)">
      <script>alert(1)</script>
      <foreignObject><iframe src="https://example.com"></iframe></foreignObject>
      <path d="M2 2h20v20H2z" fill="#123456" onclick="alert(1)" />
    </svg>"""

    sanitized = sanitize_payment_icon_svg(source).decode()

    assert '<path' in sanitized
    assert 'viewBox="0 0 24 24"' in sanitized
    assert 'onclick' not in sanitized
    assert 'onload' not in sanitized
    assert '<script' not in sanitized
    assert 'foreignObject' not in sanitized


def test_sanitizer_removes_external_references() -> None:
    source = b'<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0" fill="url(https://evil.example/a.svg#x)" /></svg>'

    sanitized = sanitize_payment_icon_svg(source).decode()

    assert '<path' in sanitized
    assert 'https://evil.example' not in sanitized
    assert 'url(' not in sanitized


def test_sanitizer_rejects_doctype_and_entities() -> None:
    source = b'<!DOCTYPE svg [<!ENTITY x "boom">]><svg><path d="M0 0" /></svg>'

    with pytest.raises(ValueError, match='entities'):
        sanitize_payment_icon_svg(source)


@pytest.mark.parametrize(
    'source',
    [b'', b'<html><path d="M0 0" /></html>', b'<svg><script>alert(1)</script></svg>'],
)
def test_sanitizer_rejects_empty_non_svg_or_non_drawable_files(source: bytes) -> None:
    with pytest.raises(ValueError):
        sanitize_payment_icon_svg(source)


def test_sanitizer_rejects_oversized_file() -> None:
    with pytest.raises(ValueError, match='256 KB'):
        sanitize_payment_icon_svg(b' ' * (MAX_PAYMENT_ICON_BYTES + 1))


def test_save_uses_random_svg_filename_and_serves_sanitized_content(tmp_path: Path) -> None:
    relative_path = save_payment_icon_svg(
        b'<svg xmlns="http://www.w3.org/2000/svg"><path d="M1 1h4v4H1z" /></svg>',
        tmp_path,
    )

    assert relative_path.startswith('payment-icons/')
    assert relative_path.endswith('.svg')
    saved = (tmp_path / relative_path).read_text(encoding='utf-8')
    assert '<path' in saved
