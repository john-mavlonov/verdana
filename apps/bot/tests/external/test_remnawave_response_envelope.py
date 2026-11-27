"""Successful Remnawave responses must satisfy the documented envelope."""

import pytest

from app.external.remnawave_api import RemnaWaveAPIError
from tests.external.test_remnawave_3_0_0 import _api_with_session, _FakeResponse


@pytest.mark.parametrize(
    'body',
    [
        '{"message":"login required"}',
        '{"error":"upstream unavailable"}',
        '[{"unexpected":"list"}]',
        '<html>proxy login</html>',
        '',
    ],
)
async def test_success_status_with_invalid_body_raises_api_error(body: str) -> None:
    api, _session = _api_with_session(_FakeResponse(200, body))

    with pytest.raises(RemnaWaveAPIError, match='missing the response envelope'):
        await api._make_request('GET', '/api/system/stats')


async def test_successful_response_envelope_is_returned() -> None:
    api, _session = _api_with_session(_FakeResponse(200, '{"response":{"status":"ok"}}'))

    assert await api._make_request('GET', '/api/system/stats') == {'response': {'status': 'ok'}}


@pytest.mark.parametrize('status', [202, 204, 205])
async def test_successful_no_content_status_is_allowed(status: int) -> None:
    api, _session = _api_with_session(_FakeResponse(status))

    assert await api._make_request('DELETE', '/api/users/42') == {}
