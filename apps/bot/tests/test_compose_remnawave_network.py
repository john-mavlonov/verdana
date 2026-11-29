"""The bot joins the Remnawave network without moving internal services."""

from pathlib import Path

import pytest
import yaml


PROJECT_ROOT = Path(__file__).resolve().parents[3]
COMPOSE_FILES = (
    PROJECT_ROOT / 'docker-compose.yml',
    PROJECT_ROOT / 'apps' / 'bot' / 'docker-compose.yml',
    PROJECT_ROOT / 'apps' / 'bot' / 'docker-compose.local.yml',
)


@pytest.mark.parametrize('compose_path', COMPOSE_FILES, ids=lambda path: str(path.name))
def test_only_bot_joins_remnawave_network(compose_path: Path) -> None:
    compose = yaml.safe_load(compose_path.read_text(encoding='utf-8'))
    bot_networks = compose['services']['bot']['networks']

    assert 'remnawave_network' in bot_networks
    network = compose['networks']['remnawave_network']
    if compose_path == PROJECT_ROOT / 'docker-compose.yml':
        assert network['external'] == '${REMNAWAVE_DOCKER_NETWORK_EXTERNAL:-false}'
    else:
        assert network['external'] is True
    assert network['name'] == '${REMNAWAVE_DOCKER_NETWORK:-remnawave-network}'

    for service_name in ('postgres', 'redis'):
        assert 'remnawave_network' not in compose['services'][service_name]['networks']
