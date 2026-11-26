#!/usr/bin/env bash
set -Eeuo pipefail
umask 077

ROOT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

usage() {
  cat <<'EOF'
Bedolaga Docker deployment helper

Usage:
  ./install.sh                 Create server .env (if absent) and deploy
  ./install.sh update [branch] Back up PostgreSQL, fast-forward branch (main by default), deploy
  ./install.sh --help          Show this help

Run from the checked-out repository as a user with Docker Compose access.
The script never removes Docker volumes or replaces an existing .env. It preserves valid settings and backs up .env before disabling empty/template values for optional integer IDs.
EOF
}

fail() {
  printf 'Ошибка: %s\n' "$*" >&2
  exit 1
}

ACTION="${1:-install}"
BRANCH="${2:-main}"

case "$ACTION" in
  --help|-h|help)
    usage
    exit 0
    ;;
  install|update)
    ;;
  *)
    usage >&2
    fail "Неизвестный режим: $ACTION"
    ;;
esac

[[ -f "$ROOT_DIR/docker-compose.yml" ]] || fail "Запустите скрипт из корня репозитория с docker-compose.yml."
[[ -f "$ROOT_DIR/.env.example" ]] || fail "Не найден .env.example."
command -v python3 >/dev/null 2>&1 || fail "Нужен Python 3 для безопасного создания .env."
command -v git >/dev/null 2>&1 || fail "Нужен Git."
command -v docker >/dev/null 2>&1 || fail "Docker не установлен. Сначала установите Docker Engine и Compose v2."

declare -a DOCKER=()
if docker compose version >/dev/null 2>&1 && docker info >/dev/null 2>&1; then
  DOCKER=(docker)
elif command -v sudo >/dev/null 2>&1 && sudo -v && sudo docker compose version >/dev/null 2>&1 && sudo docker info >/dev/null 2>&1; then
  DOCKER=(sudo docker)
else
  fail "Нет доступа к Docker Compose. Проверьте Docker Engine/Compose v2 и права пользователя на Docker."
fi

backup_database() {
  local backup_dir backup_file

  if ! "${DOCKER[@]}" compose ps --status running --services | awk '$1 == "postgres" { found = 1 } END { exit !found }'; then
    printf 'PostgreSQL ещё не запущен — резервная копия перед первым запуском не требуется.\n'
    return
  fi

  backup_dir="${BACKUP_DIR:-$HOME/verdana-backups}"
  mkdir -p "$backup_dir"
  chmod 700 "$backup_dir"
  backup_file="$backup_dir/postgres-$(date -u +%Y%m%dT%H%M%SZ).sql"

  printf 'Создаю резервную копию PostgreSQL: %s\n' "$backup_file"
  if "${DOCKER[@]}" compose exec -T postgres sh -c 'pg_dump -U "$POSTGRES_USER" "$POSTGRES_DB"' >"$backup_file"; then
    chmod 600 "$backup_file"
  else
    rm -f "$backup_file"
    fail "Не удалось сохранить PostgreSQL. Обновление остановлено; проверьте логи и доступ к базе."
  fi
}

prepare_writable_bind_mounts() {
  local -a writable_dirs=(
    "$ROOT_DIR/apps/bot/data"
    "$ROOT_DIR/apps/bot/logs"
    "$ROOT_DIR/apps/bot/locales"
    "$ROOT_DIR/apps/bot/uploads"
  )
  local -a dirs_to_chown=()
  local dir owner

  for dir in "${writable_dirs[@]}"; do
    [[ ! -L "$dir" ]] || fail "Каталог bind mount не должен быть символической ссылкой: $dir"
    mkdir -p "$dir"
    owner="$(stat -c '%u:%g' "$dir")" || fail "Не удалось определить владельца каталога: $dir"
    [[ "$owner" == "1000:1000" ]] || dirs_to_chown+=("$dir")
  done

  if ((${#dirs_to_chown[@]})); then
    if [[ "$(id -u)" == "0" ]]; then
      chown 1000:1000 "${dirs_to_chown[@]}"
    elif [[ "${DOCKER[0]}" == "sudo" ]]; then
      sudo chown 1000:1000 "${dirs_to_chown[@]}"
    elif chown 1000:1000 "${dirs_to_chown[@]}"; then
      :
    elif command -v sudo >/dev/null 2>&1 && sudo -v && sudo chown 1000:1000 "${dirs_to_chown[@]}"; then
      :
    else
      fail "Не удалось подготовить bind mount каталоги для UID/GID 1000:1000. Проверьте права или запустите установщик с sudo."
    fi
  fi

  printf 'Подготовлены bind mount каталоги для UID/GID 1000:1000 без изменения содержимого.\n'
}

wait_for_services() {
  local -a services=(postgres redis bot cabinet)
  local deadline=$((SECONDS + 300))
  local service container_id state all_healthy

  printf 'Ожидаю готовности PostgreSQL, Redis, API бота и кабинета (до 300 секунд)...\n'
  while ((SECONDS < deadline)); do
    all_healthy=1
    for service in "${services[@]}"; do
      container_id="$("${DOCKER[@]}" compose ps --all --quiet "$service")"
      if [[ -z "$container_id" ]]; then
        all_healthy=0
        continue
      fi

      state="$("${DOCKER[@]}" inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "$container_id" 2>/dev/null || true)"
      case "$state" in
        healthy)
          ;;
        unhealthy|exited|dead)
          printf 'Сервис %s не прошёл проверку готовности (состояние: %s).\n' "$service" "$state" >&2
          "${DOCKER[@]}" compose ps >&2 || true
          "${DOCKER[@]}" compose logs --no-color --tail=80 "$service" >&2 || true
          fail "Развёртывание остановлено: исправьте ошибку сервиса и повторите запуск."
          ;;
        *)
          all_healthy=0
          ;;
      esac
    done

    if ((all_healthy)); then
      "${DOCKER[@]}" compose ps
      printf 'Все сервисы прошли health-check.\n'
      return 0
    fi
    sleep 5
  done

  printf 'Не дождался готовности сервисов за 300 секунд.\n' >&2
  "${DOCKER[@]}" compose ps >&2 || true
  for service in "${services[@]}"; do
    "${DOCKER[@]}" compose logs --no-color --tail=80 "$service" >&2 || true
  done
  fail "Развёртывание не подтверждено; контейнеры оставлены запущенными для диагностики."
}

if [[ "$ACTION" == "update" ]]; then
  CURRENT_BRANCH="$(git branch --show-current)"
  [[ -n "$CURRENT_BRANCH" ]] || fail "Git находится в detached HEAD. Переключитесь на ветку $BRANCH."
  [[ "$CURRENT_BRANCH" == "$BRANCH" ]] || fail "Сейчас выбрана ветка '$CURRENT_BRANCH', а обновление запрошено для '$BRANCH'. Переключите сервер на нужную ветку вручную."
  git diff --quiet && git diff --cached --quiet || fail "Есть отслеживаемые локальные изменения. Сохраните их отдельно перед обновлением."

  if [[ "${VERDANA_INSTALL_REEXEC_AFTER_PULL:-0}" == "1" ]]; then
    unset VERDANA_INSTALL_REEXEC_AFTER_PULL
  else
    backup_database
    INSTALLER_HASH_BEFORE="$(git hash-object "$ROOT_DIR/install.sh")"
    git fetch origin "$BRANCH"
    git pull --ff-only origin "$BRANCH"
    INSTALLER_HASH_AFTER="$(git hash-object "$ROOT_DIR/install.sh")"

    if [[ "$INSTALLER_HASH_BEFORE" != "$INSTALLER_HASH_AFTER" ]]; then
      printf 'Установщик обновился; запускаю его актуальную версию.\n'
      export VERDANA_INSTALL_REEXEC_AFTER_PULL=1
      exec "$ROOT_DIR/install.sh" "$ACTION" "$BRANCH"
    fi
  fi
fi

if [[ ! -f "$ROOT_DIR/.env" ]]; then
  printf 'Создаю .env. Секреты вводятся скрыто и сохраняются только на этом сервере.\n'
  python3 - <<'PY'
from getpass import getpass
from pathlib import Path
import re
import secrets
import sys

try:
    sys.stdin = open("/dev/tty", encoding="utf-8")
except OSError:
    print("Установщик требует интерактивный терминал (/dev/tty).", file=sys.stderr)
    raise SystemExit(2)

root = Path.cwd()
template = root / ".env.example"
env_file = root / ".env"
text = template.read_text(encoding="utf-8")
lines = text.splitlines()


def ask(label: str, *, secret: bool = False, required: bool = True) -> str:
    while True:
        value = (getpass(label) if secret else input(label)).strip()
        if value or not required:
            return value
        print("Это поле обязательно.", file=sys.stderr)


def set_value(key: str, value: str) -> None:
    encoded = value
    if any(char.isspace() for char in value) or any(char in value for char in "#'\\\"$"):
        encoded = "'" + value.replace("'", "\\'") + "'"
    matcher = re.compile(r"^\s*" + re.escape(key) + r"\s*=")
    for index, line in enumerate(lines):
        if matcher.match(line):
            lines[index] = f"{key}={encoded}"
            return
    lines.append(f"{key}={encoded}")


bot_token = ask("Telegram BOT_TOKEN (ввод скрыт): ", secret=True)
admin_ids = ask("Telegram ID администратора (если несколько — через запятую): ")
remnawave_url = ask("URL панели Remnawave (например, https://panel.example.com): ")
remnawave_key = ask("API-ключ Remnawave (ввод скрыт): ", secret=True)
bot_username = ask("Username бота без @ (необязательно): ", required=False).lstrip("@")
domain_input = ask("Домен кабинета (например, cabinet.example.com; можно оставить пустым): ", required=False)

if not re.match(r"^https?://", remnawave_url, re.IGNORECASE):
    print("URL панели должен начинаться с http:// или https://", file=sys.stderr)
    raise SystemExit(2)

cabinet_origin = ""
if domain_input:
    domain = re.sub(r"^https?://", "", domain_input, flags=re.IGNORECASE).strip().strip("/")
    if not domain or any(char.isspace() for char in domain) or "/" in domain:
        print("Укажите только домен, например cabinet.example.com.", file=sys.stderr)
        raise SystemExit(2)
    cabinet_origin = f"https://{domain}"

set_value("BOT_TOKEN", bot_token)
set_value("ADMIN_IDS", admin_ids)
set_value("POSTGRES_PASSWORD", secrets.token_hex(32))
set_value("REMNAWAVE_API_URL", remnawave_url.rstrip("/"))
set_value("REMNAWAVE_API_KEY", remnawave_key)
set_value("BOT_USERNAME", bot_username)
set_value("VITE_TELEGRAM_BOT_USERNAME", bot_username)
set_value("CABINET_ENABLED", "true")
set_value("CABINET_JWT_SECRET", secrets.token_hex(32))
set_value("CABINET_URL", cabinet_origin)
set_value("CABINET_ALLOWED_ORIGINS", cabinet_origin)
set_value("CABINET_BIND", "127.0.0.1")

env_file.write_text("\n".join(lines) + "\n", encoding="utf-8")
env_file.chmod(0o600)
print(".env создан с правами доступа только для владельца файла.")
PY
else
  printf 'Найден существующий .env — сохраняю его настройки.\n'
fi

python3 - "$ROOT_DIR/.env" <<'PY'
from datetime import datetime, timezone
from pathlib import Path
import os
import re
import shutil
import sys

env_file = Path(sys.argv[1])
optional_integer_keys = {
    "ADMIN_REPORTS_TOPIC_ID",
    "MULENPAY_SHOP_ID",
    "ANORE_SHOP_ID",
    "FREEKASSA_SHOP_ID",
    "FREEKASSA_PAYMENT_SYSTEM_ID",
    "KASSA_AI_SHOP_ID",
    "SEVERPAY_MID",
    "APPLE_IAP_APP_APPLE_ID",
    "LOG_ROTATION_TOPIC_ID",
}
assignment_pattern = re.compile(
    r"^(?P<prefix>[ \t]*(?:export[ \t]+)?)(?P<key>[A-Za-z_][A-Za-z0-9_]*)[ \t]*=(?P<value>.*?)(?P<ending>\r?\n)?$"
)
with env_file.open("r", encoding="utf-8", newline="") as source:
    original_lines = source.readlines()

normalized_lines = []
disabled_keys = []
for line in original_lines:
    match = assignment_pattern.match(line)
    if not match or match.group("key") not in optional_integer_keys:
        normalized_lines.append(line)
        continue

    raw_value = match.group("value").strip()
    if raw_value.startswith("#"):
        value = ""
    else:
        value = re.split(r"\s+#", raw_value, maxsplit=1)[0].strip()
    if len(value) >= 2 and value[0] == value[-1] and value[0] in {"'", '"'}:
        value = value[1:-1].strip()

    if re.fullmatch(r"[+-]?\d+", value):
        normalized_lines.append(line)
        continue

    if not value or (value.startswith("<") and value.endswith(">")):
        normalized_lines.append(f"# install.sh disabled empty/template optional integer: {line}")
        disabled_keys.append(match.group("key"))
        continue

    print(
        f"Ошибка: {match.group('key')} должен быть целым числом. "
        "Исправьте его в .env или закомментируйте эту строку.",
        file=sys.stderr,
    )
    raise SystemExit(2)

if disabled_keys:
    timestamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S.%fZ")
    backup_file = env_file.with_name(f".env.backup-{timestamp}-{os.getpid()}")
    try:
        shutil.copy2(env_file, backup_file)
        backup_file.chmod(0o600)
        with env_file.open("w", encoding="utf-8", newline="") as destination:
            destination.writelines(normalized_lines)
    except OSError as error:
        print(f"Ошибка обработки .env; исходный файл сохранён в резервной копии, если она была создана: {error}", file=sys.stderr)
        raise SystemExit(2)

    print(f"Отключены пустые/шаблонные ID: {', '.join(sorted(set(disabled_keys)))}")
    print(f"Исходный .env сохранён: {backup_file}")
else:
    print("Проверка .env пройдена; существующие настройки сохранены.")
PY

if [[ "$ACTION" != "update" ]]; then
  backup_database
fi
prepare_writable_bind_mounts
"${DOCKER[@]}" compose config --quiet
"${DOCKER[@]}" compose up -d --build --remove-orphans
wait_for_services

printf '\nУстановка/обновление завершено.\n'
printf 'Кабинет слушает локально на 127.0.0.1:3020; настройте HTTPS reverse proxy на этот адрес.\n'
printf 'API бота по умолчанию доступен только на localhost:8080.\n'
printf 'Резервные копии PostgreSQL сохраняются в %s.\n' "${BACKUP_DIR:-$HOME/verdana-backups}"
printf 'После слияния обновлений в %s запускайте: ./install.sh update %s\n' "$BRANCH" "$BRANCH"
printf 'Не используйте docker compose down -v и не удаляйте Docker volumes.\n'
