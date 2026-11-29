"""The installer must update unattended without altering stored service data."""

from __future__ import annotations

import os
import shutil
import subprocess
from pathlib import Path

import pytest


INSTALLER = Path(__file__).resolve().parents[3] / 'install.sh'


def test_install_script_parses() -> None:
    bash = shutil.which('bash')
    if not bash:
        pytest.skip('bash unavailable')
    result = subprocess.run([bash, '-n', str(INSTALLER)], capture_output=True, text=True, check=False)  # noqa: S603
    assert result.returncode == 0, result.stderr


def test_update_preserves_database_and_local_edits() -> None:
    script = INSTALLER.read_text(encoding='utf-8')
    assert 'git stash push -m "$STASH_LABEL"' in script
    assert 'git pull --ff-only origin "$BRANCH"' in script
    assert 'git ls-files --others --exclude-standard -z' in script
    assert 'compose up -d --no-recreate postgres redis' in script
    assert 'compose up -d --build --no-deps bot cabinet' in script
    assert 'compose up -d --build --remove-orphans' not in script
    assert 'git reset --hard' not in script
    assert '"${DOCKER[@]}" compose down -v' not in script
    assert 'pg_dump -U "$POSTGRES_USER" "$POSTGRES_DB"' in script


def test_installer_stops_when_compose_cannot_list_postgres(tmp_path: Path) -> None:
    bash = shutil.which('bash')
    if not bash or not shutil.which('python3'):
        pytest.skip('bash or python3 unavailable')
    for filename in ('docker-compose.yml', '.env.example', '.env'):
        (tmp_path / filename).touch()
    shell_env = tmp_path / 'mock-docker.sh'
    shell_env.write_text(
        """git() { return 99; }
docker() {
    case "$*" in
        'compose version'|'info') return 0 ;;
        'compose ps --status running --services')
            printf '%s\\n' 'simulated Compose failure' >&2
            return 42 ;;
        *) printf '%s\\n' 'unexpected Docker operation' >&2
            return 99 ;;
    esac
}
""",
        encoding='utf-8',
        newline='\n',
    )

    result = subprocess.run(  # noqa: S603
        [bash, str(INSTALLER), 'install'],
        env={**os.environ, 'BASH_ENV': str(shell_env), 'VERDANA_INSTALL_ROOT_DIR': str(tmp_path)},
        encoding='utf-8',
        capture_output=True,
        check=False,
    )

    assert result.returncode == 1
    assert 'simulated Compose failure' in result.stderr
    assert 'Не удалось проверить состояние PostgreSQL' in result.stderr
    assert 'unexpected Docker operation' not in result.stderr
