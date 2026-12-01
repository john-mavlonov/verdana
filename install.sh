#!/usr/bin/env bash
set -Eeuo pipefail
umask 077

# Allow a one-time bootstrap of an updated installer from "git show" even if
# the old local install.sh stops before pulling because of dirty tracked files.
if [[ -n "${VERDANA_INSTALL_ROOT_DIR:-}" ]]; then
  ROOT_DIR="$(cd -- "$VERDANA_INSTALL_ROOT_DIR" && pwd)"
else
  ROOT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
fi
cd "$ROOT_DIR"

COLOR_RESET=''
COLOR_BRAND=''
COLOR_SUCCESS=''
COLOR_WARNING=''
COLOR_ERROR=''
COLOR_MUTED=''
if [[ -t 1 && -z "${NO_COLOR:-}" && "${TERM:-dumb}" != "dumb" ]]; then
  COLOR_RESET=$'\033[0m'
  COLOR_BRAND=$'\033[38;5;109m'
  COLOR_SUCCESS=$'\033[38;5;108m'
  COLOR_WARNING=$'\033[38;5;179m'
  COLOR_ERROR=$'\033[38;5;167m'
  COLOR_MUTED=$'\033[38;5;245m'
fi

report_ok() {
  printf '%b[ГОТОВО]%b %s\n' "$COLOR_SUCCESS" "$COLOR_RESET" "$*"
}

report_info() {
  printf '%b[ОТЧЁТ]%b %s\n' "$COLOR_MUTED" "$COLOR_RESET" "$*"
}

report_warning() {
  printf '%b[ВНИМАНИЕ]%b %s\n' "$COLOR_WARNING" "$COLOR_RESET" "$*" >&2
}

report_error() {
  printf '%b[ОШИБКА]%b %s\n' "$COLOR_ERROR" "$COLOR_RESET" "$*" >&2
}

show_banner() {
  printf '\n%b┏━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━┓%b\n' "$COLOR_BRAND" "$COLOR_RESET"
  printf '%b┃                                                              ┃%b\n' "$COLOR_BRAND" "$COLOR_RESET"
  printf '%b┃                        V E R D A N A                         ┃%b\n' "$COLOR_BRAND" "$COLOR_RESET"
  printf '%b┃                      I N S T A L L E R                       ┃%b\n' "$COLOR_BRAND" "$COLOR_RESET"
  printf '%b┃                                                              ┃%b\n' "$COLOR_BRAND" "$COLOR_RESET"
  printf '%b┗━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━┛%b\n\n' "$COLOR_BRAND" "$COLOR_RESET"
}

run_silent_step() {
  local label="$1"
  shift
  local log_file exit_code
  log_file="$(mktemp)"

  if "$@" >"$log_file" 2>&1; then
    rm -f "$log_file"
    report_ok "$label"
    return 0
  else
    exit_code=$?
    report_error "$label завершился с кодом $exit_code"
    if [[ -s "$log_file" ]]; then
      printf '%s\n' '--- Подробности ошибки ---' >&2
      cat "$log_file" >&2
      printf '%s\n' '--- Конец подробностей ---' >&2
    fi
    rm -f "$log_file"
    return "$exit_code"
  fi
}

show_banner

usage() {
  cat <<'EOF'
VERDANA INSTALLER

Использование:
  ./install.sh                 Обновить main из Git и развернуть проект
  ./install.sh update [ветка]  Обновить указанную ветку и развернуть проект
  ./install.sh install         Развернуть текущую копию без Git-обновления
  ./install.sh --help          Показать эту справку

Запускайте из корня существующего Git-клона. Скрипт сохраняет .env и Docker volumes,
делает резервную копию PostgreSQL перед обновлением и проверяет готовность сервисов.
Локальные правки отслеживаемых файлов автоматически сохраняются в Git stash;
конфликтующие с обновлением новые файлы архивируются вне репозитория.
Существующий контейнер PostgreSQL не пересоздаётся автоматически.
Подробный вывод команд скрыт; при ошибке выводятся её точная причина и диагностические детали.
EOF
}

fail() {
  report_error "$*"
  exit 1
}

ACTION="${1:-update}"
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

[[ -f "$ROOT_DIR/docker-compose.yml" ]] || fail 'Не найден docker-compose.yml в корне проекта.'
[[ -f "$ROOT_DIR/.env.example" ]] || fail 'Не найден .env.example.'
command -v python3 >/dev/null 2>&1 || fail 'Не найден Python 3.'
command -v git >/dev/null 2>&1 || fail 'Не найден Git.'
command -v docker >/dev/null 2>&1 || fail 'Не установлен Docker.'
report_ok 'Проверки проекта и необходимых программ пройдены.'

declare -a DOCKER=()
if docker compose version >/dev/null 2>&1 && docker info >/dev/null 2>&1; then
  DOCKER=(docker)
  report_ok 'Доступ к Docker подтверждён для текущего пользователя.'
elif command -v sudo >/dev/null 2>&1 && sudo -v && sudo docker compose version >/dev/null 2>&1 && sudo docker info >/dev/null 2>&1; then
  DOCKER=(sudo docker)
  report_ok 'Доступ к Docker подтверждён через sudo.'
else
  fail 'Нет доступа к Docker Compose. Нужен работающий Docker Engine и право запускать его через sudo или группу docker.'
fi

backup_database() {
  local running_services backup_dir backup_file log_file exit_code

  if ! running_services="$("${DOCKER[@]}" compose ps --status running --services)"; then
    fail 'Не удалось проверить состояние PostgreSQL. Развёртывание остановлено перед резервным копированием.'
  fi
  if ! awk '$1 == "postgres" { found = 1 } END { exit !found }' <<< "$running_services"; then
    report_info 'PostgreSQL ещё не запущен; резервная копия перед первым запуском не требуется.'
    return
  fi

  backup_dir="${BACKUP_DIR:-$HOME/verdana-backups}"
  mkdir -p "$backup_dir"
  chmod 700 "$backup_dir"
  backup_file="$backup_dir/postgres-$(date -u +%Y%m%dT%H%M%SZ).sql"
  log_file="$(mktemp)"

  if "${DOCKER[@]}" compose exec -T postgres sh -c 'pg_dump -U "$POSTGRES_USER" "$POSTGRES_DB"' >"$backup_file" 2>"$log_file"; then
    chmod 600 "$backup_file"
    rm -f "$log_file"
    report_ok "Резервная копия PostgreSQL создана: $backup_file"
  else
    exit_code=$?
    rm -f "$backup_file"
    report_error "Резервная копия PostgreSQL не создана (код $exit_code)"
    if [[ -s "$log_file" ]]; then
      printf '%s\n' '--- Подробности ошибки ---' >&2
      cat "$log_file" >&2
      printf '%s\n' '--- Конец подробностей ---' >&2
    fi
    rm -f "$log_file"
    fail 'Обновление остановлено, чтобы не менять проект без резервной копии базы.'
  fi
}

prepare_locales_bind_mount() {
  local dir="$ROOT_DIR/apps/bot/locales"
  local owner target_owner mode
  [[ ! -L "$dir" ]] || fail "Каталог bind mount не должен быть символической ссылкой: $dir"
  mkdir -p "$dir"
  owner="$(stat -c '%u:%g' "$dir")" || fail "Не удалось определить владельца каталога: $dir"
  target_owner="$(id -u):1000"

  # Git needs write access to the directory to replace tracked locale files.
  # The bot can write through its group (GID 1000); new files inherit that group.
  if [[ "$owner" != "$target_owner" ]] &&
    ! chown "$target_owner" "$dir" 2>/dev/null; then
    if ! command -v sudo >/dev/null 2>&1 || ! sudo chown "$target_owner" "$dir"; then
      fail "Не удалось настроить владельца каталога локализаций: $dir"
    fi
  fi
  mode="$(stat -c '%a' "$dir")" || fail "Не удалось определить права каталога: $dir"
  if (( (8#$mode & 8#2770) != 8#2770 )); then
    if ! chmod u+rwx,g+rwx,g+s "$dir" 2>/dev/null || [[ ! -g "$dir" ]]; then
      if ! command -v sudo >/dev/null 2>&1 || ! sudo chmod u+rwx,g+rwx,g+s "$dir"; then
        fail "Не удалось настроить права каталога локализаций: $dir"
      fi
    fi
  fi
}

prepare_writable_bind_mounts() {
  local -a writable_dirs=(
    "$ROOT_DIR/apps/bot/data"
    "$ROOT_DIR/apps/bot/logs"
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

  report_ok 'Bind mount каталоги подготовлены для UID/GID 1000:1000; содержимое не изменялось.'
}

wait_for_services() {
  local -a services=(postgres redis bot cabinet)
  local -a healthy_services=()
  local deadline=$((SECONDS + 300))
  local service container_id state all_healthy

  while ((SECONDS < deadline)); do
    all_healthy=1
    healthy_services=()
    for service in "${services[@]}"; do
      container_id="$("${DOCKER[@]}" compose ps --all --quiet "$service" 2>/dev/null || true)"
      if [[ -z "$container_id" ]]; then
        all_healthy=0
        continue
      fi

      state="$("${DOCKER[@]}" inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "$container_id" 2>/dev/null || true)"
      case "$state" in
        healthy)
          healthy_services+=("$service: healthy")
          ;;
        unhealthy|exited|dead)
          report_error "Сервис $service не прошёл health-check (состояние: $state)."
          "${DOCKER[@]}" compose ps >&2 || true
          "${DOCKER[@]}" compose logs --no-color --tail=80 "$service" >&2 || true
          fail 'Развёртывание остановлено. Подробная причина указана в выводе выше.'
          ;;
        *)
          all_healthy=0
          ;;
      esac
    done

    if ((all_healthy)); then
      report_ok "Все health-check пройдены: ${healthy_services[*]}"
      return 0
    fi
    sleep 5
  done

  report_error 'Сервисы не прошли health-check за 300 секунд; контейнеры оставлены для диагностики.'
  "${DOCKER[@]}" compose ps >&2 || true
  for service in "${services[@]}"; do
    "${DOCKER[@]}" compose logs --no-color --tail=80 "$service" >&2 || true
  done
  fail 'Развёртывание не подтверждено; проверьте ошибки сервисов выше.'
}

# On a first install, Compose needs the generated .env before it can list services.
BACKUP_AFTER_ENV=0
if [[ "$ACTION" == "install" || ! -f "$ROOT_DIR/.env" ]]; then
  BACKUP_AFTER_ENV=1
fi

if [[ "$ACTION" == "update" ]]; then
  CURRENT_BRANCH="$(git branch --show-current)"
  [[ -n "$CURRENT_BRANCH" ]] || fail "Git находится в detached HEAD. Переключитесь на ветку $BRANCH."
  [[ "$CURRENT_BRANCH" == "$BRANCH" ]] || fail "Активна ветка '$CURRENT_BRANCH', а запрос обновления предназначен для '$BRANCH'."

  if [[ "${VERDANA_INSTALL_REEXEC_AFTER_PULL:-0}" == "1" ]]; then
    unset VERDANA_INSTALL_REEXEC_AFTER_PULL
  else
    UPDATE_COMMIT_BEFORE="$(git rev-parse --short HEAD)"
    if [[ "$BACKUP_AFTER_ENV" == "0" ]]; then
      backup_database
    fi
    prepare_locales_bind_mount
    INSTALLER_HASH_BEFORE="$(git hash-object "$ROOT_DIR/install.sh")"

    run_silent_step "Получение изменений из origin/$BRANCH" git fetch origin "$BRANCH"

    # Never discard local edits during a deployment. Leave them in Git stash:
    # applying old code on top of a new release is not safe for unattended updates.
    LOCAL_CHANGES="$( { git diff --name-only; git diff --cached --name-only; } | sort -u )"
    if [[ -n "$LOCAL_CHANGES" ]]; then
      STASH_LABEL="verdana-install-auto-$(date -u +%Y%m%dT%H%M%SZ)"
      run_silent_step "Сохранение локальных правок в Git stash" git stash push -m "$STASH_LABEL"
      report_warning "Локальные изменения сохранены в Git stash ($STASH_LABEL), не применяются поверх обновления."
    fi

    # An untracked file may become tracked by the new release. Preserve it in
    # a private directory outside the clone before fast-forwarding.
    UNTRACKED_BACKUP_DIR=""
    BACKUP_ROOT="${BACKUP_DIR:-$HOME/verdana-backups}"
    while IFS= read -r -d '' LOCAL_FILE; do
      CONFLICT_PATH="$LOCAL_FILE"
      IS_CONFLICT=0
      while :; do
        # A tree (directory) is not a collision: only tracked files/symlinks
        # replacing local untracked paths need to be archived.
        OBJECT_TYPE="$(git cat-file -t "origin/$BRANCH:$CONFLICT_PATH" 2>/dev/null || true)"
        if [[ -n "$OBJECT_TYPE" && "$OBJECT_TYPE" != "tree" ]]; then
          IS_CONFLICT=1
          break
        fi
        [[ "$CONFLICT_PATH" == */* ]] || break
        CONFLICT_PATH="${CONFLICT_PATH%/*}"
      done
      [[ "$IS_CONFLICT" == "1" ]] || continue
      if [[ -z "$UNTRACKED_BACKUP_DIR" ]]; then
        UNTRACKED_BACKUP_DIR="$BACKUP_ROOT/git-untracked-$(date -u +%Y%m%dT%H%M%SZ)-$$"
        mkdir -p "$UNTRACKED_BACKUP_DIR"
        chmod 700 "$UNTRACKED_BACKUP_DIR"
      fi
      mkdir -p "$UNTRACKED_BACKUP_DIR/$(dirname -- "$LOCAL_FILE")"
      mv -- "$ROOT_DIR/$LOCAL_FILE" "$UNTRACKED_BACKUP_DIR/$LOCAL_FILE" ||
        fail "Не удалось безопасно сохранить конфликтующий файл: $LOCAL_FILE"
    done < <(git ls-files --others --exclude-standard -z)

    if [[ -n "$UNTRACKED_BACKUP_DIR" ]]; then
      report_warning "Конфликтующие новые файлы сохранены: $UNTRACKED_BACKUP_DIR"
    fi

    run_silent_step "Обновление проекта fast-forward" git pull --ff-only origin "$BRANCH"
    UPDATE_COMMIT_AFTER="$(git rev-parse --short HEAD)"
    INSTALLER_HASH_AFTER="$(git hash-object "$ROOT_DIR/install.sh")"

    if [[ "$UPDATE_COMMIT_BEFORE" == "$UPDATE_COMMIT_AFTER" ]]; then
      report_info "Git: проект уже актуален ($UPDATE_COMMIT_AFTER)."
    else
      report_ok "Git: проект обновлён ($UPDATE_COMMIT_BEFORE → $UPDATE_COMMIT_AFTER)."
    fi

    if [[ "$INSTALLER_HASH_BEFORE" != "$INSTALLER_HASH_AFTER" ]]; then
      report_info 'Версия установщика обновилась; будет запущена актуальная версия.'
      export VERDANA_INSTALL_REEXEC_AFTER_PULL=1
      exec "$ROOT_DIR/install.sh" "$ACTION" "$BRANCH"
    fi
  fi
fi

if [[ ! -f "$ROOT_DIR/.env" ]]; then
  report_info 'Файл .env отсутствует; требуется первичная настройка. Значения секретов вводятся скрыто.'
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

if [[ "$BACKUP_AFTER_ENV" == "1" ]]; then
  backup_database
fi
prepare_locales_bind_mount
prepare_writable_bind_mounts
"${DOCKER[@]}" compose config --quiet
# PostgreSQL and Redis keep their named volumes and existing containers.
# Never recreate a running database container as a side effect of bot updates.
run_silent_step 'Проверка/запуск существующих PostgreSQL и Redis' "${DOCKER[@]}" compose up -d --no-recreate postgres redis
run_silent_step 'Обновление бота и кабинета без пересоздания базы' "${DOCKER[@]}" compose up -d --build --no-deps bot cabinet
wait_for_services

printf '\nУстановка/обновление завершено.\n'
printf 'Кабинет слушает локально на 127.0.0.1:3020; настройте HTTPS reverse proxy на этот адрес.\n'
printf 'API бота по умолчанию доступен только на localhost:8080.\n'
printf 'Резервные копии PostgreSQL сохраняются в %s.\n' "${BACKUP_DIR:-$HOME/verdana-backups}"
printf 'После слияния обновлений в %s запускайте: ./install.sh update %s\n' "$BRANCH" "$BRANCH"
printf 'Не используйте docker compose down -v и не удаляйте Docker volumes.\n'
