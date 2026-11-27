"""Successful Remnawave responses must satisfy the documented envelope."""

import pytest

from app.external.remnawave_api import RemnaWaveAPI, RemnaWaveAPIError, safe_remnawave_api_origin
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


async def test_json_null_is_distinguished_from_invalid_json() -> None:
    response = _FakeResponse(200, 'null')
    response.headers['Content-Type'] = 'application/json'
    api, _session = _api_with_session(response)

    with pytest.raises(RemnaWaveAPIError) as error:
        await api._make_request('GET', '/api/system/stats')

    assert error.value.response_data['response_type'] == 'NoneType'


async def test_invalid_json_is_reported_as_invalid_json() -> None:
    api, _session = _api_with_session(_FakeResponse(200, '<html>login</html>'))

    with pytest.raises(RemnaWaveAPIError) as error:
        await api._make_request('GET', '/api/system/stats')

    assert error.value.response_data['response_type'] == 'invalid_json'


async def test_invalid_base_url_is_rejected_without_echoing_it() -> None:
    invalid_url = 'eyJhbGciOiJIUzI1NiJ9.fake-token'
    api = RemnaWaveAPI(invalid_url, 'api-key')

    with pytest.raises(RemnaWaveAPIError, match='absolute HTTP') as error:
        await api.__aenter__()

    assert invalid_url not in str(error.value)


def test_safe_api_origin_removes_path_and_rejects_credentials() -> None:
    assert safe_remnawave_api_origin('https://panel.example.com:8443/prefix') == 'https://panel.example.com:8443'
    assert safe_remnawave_api_origin('https://user:password@panel.example.com') is None
    assert safe_remnawave_api_origin('a-token-not-a-url') is None


@pytest.mark.parametrize('status', [202, 204, 205])
async def test_successful_no_content_status_is_allowed(status: int) -> None:
    api, _session = _api_with_session(_FakeResponse(status))

    assert await api._make_request('DELETE', '/api/users/42') == {}
