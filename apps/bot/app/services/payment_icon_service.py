"""Validation and storage for admin-uploaded payment-method SVG icons."""

from __future__ import annotations

import re
import uuid
import xml.etree.ElementTree as ET
from pathlib import Path

from defusedxml.common import DefusedXmlException
from defusedxml.ElementTree import fromstring


SVG_NAMESPACE = 'http://www.w3.org/2000/svg'
MAX_PAYMENT_ICON_BYTES = 256 * 1024

_ALLOWED_ELEMENTS = frozenset(
    {
        'svg',
        'g',
        'path',
        'circle',
        'rect',
        'ellipse',
        'line',
        'polyline',
        'polygon',
        'defs',
        'linearGradient',
        'radialGradient',
        'stop',
        'clipPath',
        'mask',
    }
)
_ALLOWED_ATTRIBUTES = frozenset(
    {
        'viewBox',
        'width',
        'height',
        'fill',
        'fill-rule',
        'fill-opacity',
        'stroke',
        'stroke-width',
        'stroke-linecap',
        'stroke-linejoin',
        'stroke-miterlimit',
        'stroke-dasharray',
        'stroke-dashoffset',
        'stroke-opacity',
        'opacity',
        'd',
        'x',
        'y',
        'x1',
        'y1',
        'x2',
        'y2',
        'cx',
        'cy',
        'r',
        'rx',
        'ry',
        'points',
        'transform',
        'id',
        'offset',
        'stop-color',
        'stop-opacity',
        'gradientUnits',
        'gradientTransform',
        'spreadMethod',
        'clip-path',
        'mask',
        'preserveAspectRatio',
    }
)
_DRAWABLE_ELEMENTS = frozenset({'path', 'circle', 'rect', 'ellipse', 'line', 'polyline', 'polygon'})
_SAFE_VALUE_RE = re.compile(r'^[A-Za-z0-9_\s.,%+()/#-]+$')
_SAFE_ID_RE = re.compile(r'^[A-Za-z_][A-Za-z0-9_.-]{0,63}$')
_LOCAL_URL_RE = re.compile(r'^url\(#([A-Za-z_][A-Za-z0-9_.-]{0,63})\)$')


def _local_name(tag: str) -> tuple[str, str | None]:
    if tag.startswith('{') and '}' in tag:
        namespace, name = tag[1:].split('}', 1)
        return name, namespace
    return tag, None


def _sanitize_element(source: ET.Element) -> tuple[ET.Element | None, bool]:
    name, namespace = _local_name(source.tag)
    if namespace not in (None, SVG_NAMESPACE) or name not in _ALLOWED_ELEMENTS:
        return None, False

    target = ET.Element(name)
    for raw_name, value in source.attrib.items():
        attribute, attribute_namespace = _local_name(raw_name)
        if attribute_namespace is not None or attribute not in _ALLOWED_ATTRIBUTES:
            continue
        value = value.strip()
        if not value or not _SAFE_VALUE_RE.fullmatch(value):
            continue
        if attribute == 'id' and not _SAFE_ID_RE.fullmatch(value):
            continue
        if attribute in {'clip-path', 'mask'} and not _LOCAL_URL_RE.fullmatch(value):
            continue
        if attribute in {'fill', 'stroke'} and value.startswith('url(') and not _LOCAL_URL_RE.fullmatch(value):
            continue
        if attribute == 'stop-color' and value.startswith('url('):
            continue
        target.set(attribute, value)

    has_drawable = name in _DRAWABLE_ELEMENTS
    for child in source:
        sanitized_child, child_has_drawable = _sanitize_element(child)
        if sanitized_child is not None:
            target.append(sanitized_child)
            has_drawable = has_drawable or child_has_drawable
    return target, has_drawable


def sanitize_payment_icon_svg(data: bytes) -> bytes:
    """Return a small SVG containing only inert, local vector elements."""
    if not data or len(data) > MAX_PAYMENT_ICON_BYTES:
        raise ValueError('SVG must be between 1 byte and 256 KB')
    upper_data = data.upper()
    if b'<!DOCTYPE' in upper_data or b'<!ENTITY' in upper_data:
        raise ValueError('SVG document types and entities are not allowed')

    try:
        source = fromstring(data)
    except (ET.ParseError, DefusedXmlException) as error:
        raise ValueError('Invalid SVG document') from error

    root_name, root_namespace = _local_name(source.tag)
    if root_name != 'svg' or root_namespace not in (None, SVG_NAMESPACE):
        raise ValueError('The uploaded file must have an SVG root element')

    clean, has_drawable = _sanitize_element(source)
    if clean is None or not has_drawable:
        raise ValueError('SVG must contain at least one supported vector shape')
    clean.set('xmlns', SVG_NAMESPACE)
    if 'viewBox' not in clean.attrib:
        clean.set('viewBox', '0 0 24 24')

    return ET.tostring(clean, encoding='utf-8', xml_declaration=True)


def save_payment_icon_svg(data: bytes, upload_path: Path) -> str:
    """Sanitize and atomically save an icon under the public uploads directory."""
    sanitized = sanitize_payment_icon_svg(data)
    target_dir = upload_path / 'payment-icons'
    target_dir.mkdir(parents=True, exist_ok=True)
    filename = f'{uuid.uuid4().hex}.svg'
    target = target_dir / filename
    temporary = target.with_suffix('.tmp')
    try:
        temporary.write_bytes(sanitized)
        temporary.replace(target)
    except OSError:
        temporary.unlink(missing_ok=True)
        raise
    return f'payment-icons/{filename}'
