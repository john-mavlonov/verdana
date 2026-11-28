"""The installer must update unattended without altering stored service data."""

from __future__ import annotations

import shutil
import subprocess
from pathlib import Path

import pytest


INSTALLER = Path(__file__).resolve().parents[3] / 'install.sh'


def test_install_script_parses() -> None:
    bash = shutil.which('bash')
    if not bash:
        pytest.skip('bash unavailable')
    result = subprocess.run([bash, '-n', str(INSTALLER)], capture_output=True, text=True, check=False)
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
