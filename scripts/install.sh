#!/usr/bin/env bash
# ИНФАТОН — Установщик платформы BLATHER
# Версия: 1.0.0
# Запуск: curl -fsSL https://get.infaton.dev | bash
# Или локально: bash install.sh

set -euo pipefail

# Цвета для вывода
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Константы
APP_NAME="blather"
APP_USER="${APP_USER:-blather}"
APP_GROUP="${APP_GROUP:-blather}"
INSTALL_DIR="/opt/${APP_NAME}"
CONFIG_DIR="/etc/${APP_NAME}"
DATA_DIR="/var/lib/${APP_NAME}"
LOG_DIR="/var/log/${APP_NAME}"
SERVICE_NAME="${APP_NAME}"
PORT="${PORT:-3000}"
NODE_VERSION_REQUIRED="20"

# Функции логирования
log_info() { echo -e "${BLUE}[INFO]${NC} $*"; }
log_success() { echo -e "${GREEN}[OK]${NC} $*"; }
log_warn() { echo -e "${YELLOW}[WARN]${NC} $*"; }
log_error() { echo -e "${RED}[ERROR]${NC} $*"; }
log_step() { echo -e "\n${BLUE}=== $* ===${NC}"; }

# Проверка root
check_root() {
    if [[ $EUID -ne 0 ]]; then
        log_error "Скрипт должен запускаться от root (sudo)"
        exit 1
    fi
}

# Проверка ОС
check_os() {
    log_step "Проверка операционной системы"
    if [[ "$OSTYPE" == "linux-gnu"* ]]; then
        OS="linux"
        if [[ -f /etc/os-release ]]; then
            . /etc/os-release
            log_info "Обнаружен: $PRETTY_NAME"
        fi
    elif [[ "$OSTYPE" == "darwin"* ]]; then
        OS="macos"
        log_info "Обнаружен: macOS $(sw_vers -productVersion)"
    else
        log_error "Неподдерживаемая ОС: $OSTYPE"
        exit 1
    fi
    log_success "ОС поддерживается: $OS"
}

# Проверка зависимостей
check_dependencies() {
    log_step "Проверка зависимостей"
    
    # Node.js
    if command -v node &> /dev/null; then
        NODE_VER=$(node --version | sed 's/v//' | cut -d. -f1)
        if [[ $NODE_VER -ge $NODE_VERSION_REQUIRED ]]; then
            log_success "Node.js $(node --version) >= ${NODE_VERSION_REQUIRED}"
        else
            log_error "Node.js версии ${NODE_VERSION_REQUIRED}+ требуется (найдено: $(node --version))"
            exit 1
        fi
    else
        log_error "Node.js не установлен"
        exit 1
    fi
    
    # npm
    if command -v npm &> /dev/null; then
        log_success "npm $(npm --version)"
    else
        log_error "npm не установлен"
        exit 1
    fi
    
    # bun (опционально, для сборки бинарника)
    if command -v bun &> /dev/null; then
        log_success "bun $(bun --version) доступен"
        HAS_BUN=true
    else
        log_warn "bun не установлен (бинарник не будет собран)"
        HAS_BUN=false
    fi
    
    # systemd / launchd
    if [[ "$OS" == "linux" ]]; then
        if command -v systemctl &> /dev/null; then
            log_success "systemd доступен"
        else
            log_warn "systemd не найден"
        fi
    elif [[ "$OS" == "macos" ]]; then
        log_success "launchd доступен"
    fi
}

# Создание пользователя и группы
create_user() {
    log_step "Создание пользователя и группы"
    
    if id "$APP_USER" &>/dev/null; then
        log_info "Пользователь $APP_USER уже существует"
    else
        if [[ "$OS" == "linux" ]]; then
            groupadd -r "$APP_GROUP" 2>/dev/null || true
            useradd -r -g "$APP_GROUP" -d "$DATA_DIR" -s /usr/sbin/nologin "$APP_USER" 2>/dev/null || true
        elif [[ "$OS" == "macos" ]]; then
            # На macOS создаем через dscl
            if ! dscl . -read "/Users/$APP_USER" &>/dev/null; then
                # Находим свободный UID
                MAX_UID=$(dscl . -list /Users UniqueID | awk '{print $2}' | sort -n | tail -1)
                NEW_UID=$((MAX_UID + 1))
                dscl . -create "/Users/$APP_USER" 2>/dev/null || true
                dscl . -create "/Users/$APP_USER" UserShell /usr/bin/false 2>/dev/null || true
                dscl . -create "/Users/$APP_USER" RealName "BLATHER Service" 2>/dev/null || true
                dscl . -create "/Users/$APP_USER" UniqueID "$NEW_UID" 2>/dev/null || true
                dscl . -create "/Users/$APP_USER" PrimaryGroupID 20 2>/dev/null || true  # staff group
                dscl . -create "/Users/$APP_USER" NFSHomeDirectory "$DATA_DIR" 2>/dev/null || true
            fi
        fi
        log_success "Пользователь $APP_USER создан/проверен"
    fi
}

# Создание директорий
create_directories() {
    log_step "Создание директорий"
    
    mkdir -p "$INSTALL_DIR"
    mkdir -p "$CONFIG_DIR"
    mkdir -p "$DATA_DIR"
    mkdir -p "$LOG_DIR"
    mkdir -p "$DATA_DIR/projects"
    mkdir -p "$DATA_DIR/runs"
    mkdir -p "$DATA_DIR/cabinet/cases"
    mkdir -p "$DATA_DIR/cabinet/exports"
    mkdir -p "$DATA_DIR/memory"
    
    # Права доступа
    chown -R "$APP_USER:$APP_GROUP" "$INSTALL_DIR"
    chown -R "$APP_USER:$APP_GROUP" "$CONFIG_DIR"
    chown -R "$APP_USER:$APP_GROUP" "$DATA_DIR"
    chown -R "$APP_USER:$APP_GROUP" "$LOG_DIR"
    
    chmod 750 "$CONFIG_DIR"
    chmod 750 "$DATA_DIR"
    chmod 750 "$LOG_DIR"
    
    log_success "Директории созданы"
}

# Установка приложения
install_app() {
    log_step "Установка приложения"
    
    # Определяем источник установки
    SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
    PROJECT_ROOT="$(dirname "$SCRIPT_DIR")"
    
    # Копируем файлы приложения
    log_info "Копирование файлов в $INSTALL_DIR..."
    rsync -a --exclude 'node_modules' --exclude 'dist' --exclude '.git' --exclude '*.log' \
        "$PROJECT_ROOT/" "$INSTALL_DIR/"
    
    # Устанавливаем зависимости production
    log_info "Установка production зависимостей..."
    cd "$INSTALL_DIR"
    sudo -u "$APP_USER" npm ci --production --ignore-scripts 2>&1 | tail -20
    
    log_success "Приложение установлено"
}

# Сборка бинарника (если есть bun)
build_binary() {
    if [[ "$HAS_BUN" != "true" ]]; then
        log_warn "Пропуск сборки бинарника (bun не установлен)"
        return 0
    fi
    
    log_step "Сборка бинарника"
    
    cd "$INSTALL_DIR"
    log_info "Сборка бинарника через bun..."
    
    if sudo -u "$APP_USER" bun build --compile --target=bun --outfile=dist/blather src/mastra.ts 2>&1; then
        chmod +x dist/blather
        chown "$APP_USER:$APP_GROUP" dist/blather
        log_success "Бинарник собран: $INSTALL_DIR/dist/blather"
    else
        log_warn "Не удалось собрать бинарник (запустится через node)"
    fi
}

# Генерация конфигурации
generate_config() {
    log_step "Генерация конфигурации"
    
    # Генерируем секреты
    JWT_SECRET=$(openssl rand -base64 32)
    SESSION_SECRET=$(openssl rand -base64 32)
    API_KEY=$(openssl rand -base64 24)
    
    cat > "$CONFIG_DIR/config.yaml" <<EOF
# ИНФАТОН BLATHER — Конфигурация
# Автоматически сгенерировано установщиком

app:
  name: "blather"
  version: "1.0.0"
  env: "production"
  port: $PORT
  host: "0.0.0.0"
  
  # Безопасность
  jwtSecret: "$JWT_SECRET"
  sessionSecret: "$SESSION_SECRET"
  apiKey: "$API_KEY"
  
  # Сессии
  session:
    ttlHours: 12
    rememberMeTtlHours: 168
    cookieName: "blather_session"
    cookieSecure: true
    cookieSameSite: "strict"

database:
  type: "libsql"
  url: "file:$DATA_DIR/blather-memory.db"
  id: "blather-storage"

storage:
  dataDir: "$DATA_DIR"
  logDir: "$LOG_DIR"
  uploadDir: "$DATA_DIR/uploads"

logging:
  level: "info"
  dir: "$LOG_DIR"
  maxFiles: 10
  maxSize: "10m"

# Внешние сервисы (опционально)
external:
  neo4j:
    enabled: false
    uri: "bolt://localhost:7687"
    username: "neo4j"
    password: ""
  graphiti:
    enabled: false
    url: "http://localhost:8000"
    apiKey: ""

# MCP серверы
mcp:
  servers:
    - project
    - world
    - memory
    - cabinet
    - brand

# Code Mode
codeMode:
  enabled: true
  timeout: 60000
  memoryLimit: 128

# Бренд
brand:
  name: "BLATHER"
  tagline: "Аналитика"
  logoPath: "assets/brand/blather-logo.jpg"
EOF
    
    chown "$APP_USER:$APP_GROUP" "$CONFIG_DIR/config.yaml"
    chmod 640 "$CONFIG_DIR/config.yaml"
    
    log_success "Конфигурация создана: $CONFIG_DIR/config.yaml"
}

# Настройка systemd / launchd
setup_service() {
    log_step "Настройка системного сервиса"
    
    if [[ "$OS" == "linux" ]]; then
        # systemd
        cat > "/etc/systemd/system/${SERVICE_NAME}.service" <<EOF
[Unit]
Description=ИНФАТОН BLATHER Platform
Documentation=https://infaton.ru
After=network.target

[Service]
Type=simple
User=$APP_USER
Group=$APP_GROUP
WorkingDirectory=$INSTALL_DIR
Environment=NODE_ENV=production
Environment=CONFIG_PATH=$CONFIG_DIR/config.yaml
ExecStart=$INSTALL_DIR/dist/blather
Restart=on-failure
RestartSec=5
StandardOutput=append:$LOG_DIR/blather.log
StandardError=append:$LOG_DIR/blather-error.log
SyslogIdentifier=$SERVICE_NAME

# Безопасность
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=$DATA_DIR $LOG_DIR $CONFIG_DIR

[Install]
WantedBy=multi-user.target
EOF
        
        systemctl daemon-reload
        systemctl enable "$SERVICE_NAME"
        log_success "Systemd сервис создан и включен"
        
    elif [[ "$OS" == "macos" ]]; then
        # launchd
        cat > "/Library/LaunchDaemons/com.infaton.${SERVICE_NAME}.plist" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>Label</key>
    <string>com.infaton.${SERVICE_NAME}</string>
    <key>ProgramArguments</key>
    <array>
        <string>$INSTALL_DIR/dist/blather</string>
    </array>
    <key>WorkingDirectory</key>
    <string>$INSTALL_DIR</string>
    <key>EnvironmentVariables</key>
    <dict>
        <key>NODE_ENV</key>
        <string>production</string>
        <key>CONFIG_PATH</key>
        <string>$CONFIG_DIR/config.yaml</string>
    </dict>
    <key>RunAtLoad</key>
    <true/>
    <key>KeepAlive</key>
    <true/>
    <key>StandardOutPath</key>
    <string>$LOG_DIR/blather.log</string>
    <key>StandardErrorPath</key>
    <string>$LOG_DIR/blather-error.log</string>
    <key>UserName</key>
    <string>$APP_USER</string>
    <key>GroupName</key>
    <string>$APP_GROUP</string>
</dict>
</plist>
EOF
        
        launchctl load "/Library/LaunchDaemons/com.infaton.${SERVICE_NAME}.plist"
        log_success "LaunchDaemon создан и загружен"
    fi
}

# Проверка работоспособности
health_check() {
    log_step "Проверка работоспособности"
    
    # Запускаем сервис
    if [[ "$OS" == "linux" ]]; then
        systemctl start "$SERVICE_NAME"
        sleep 3
        if systemctl is-active --quiet "$SERVICE_NAME"; then
            log_success "Сервис запущен"
        else
            log_error "Сервис не запустился"
            systemctl status "$SERVICE_NAME" --no-pager
            return 1
        fi
    elif [[ "$OS" == "macos" ]]; then
        launchctl start "com.infaton.${SERVICE_NAME}"
        sleep 3
        if launchctl list | grep -q "com.infaton.${SERVICE_NAME}"; then
            log_success "Сервис запущен"
        else
            log_error "Сервис не запустился"
            return 1
        fi
    fi
    
    # HTTP health check
    sleep 2
    if curl -sf "http://localhost:$PORT/health" > /dev/null 2>&1; then
        log_success "HTTP health check пройден"
    else
        log_warn "Health endpoint недоступен (возможно, не реализован)"
    fi
}

# Вывод итоговой информации
print_summary() {
    log_step "Установка завершена!"
    
    echo -e "\n${GREEN}=== ИНФАТОН BLATHER успешно установлен ===${NC}\n"
    echo -e "Установка:     $INSTALL_DIR"
    echo -e "Конфигурация:  $CONFIG_DIR/config.yaml"
    echo -e "Данные:        $DATA_DIR"
    echo -e "Логи:          $LOG_DIR"
    echo -e "Порт:          $PORT"
    echo -e "Пользователь:  $APP_USER"
    echo -e ""
    echo -e "${BLUE}Управление сервисом:${NC}"
    if [[ "$OS" == "linux" ]]; then
        echo -e "  Запуск:      sudo systemctl start $SERVICE_NAME"
        echo -e "  Остановка:   sudo systemctl stop $SERVICE_NAME"
        echo -e "  Статус:      sudo systemctl status $SERVICE_NAME"
        echo -e "  Логи:        sudo journalctl -u $SERVICE_NAME -f"
    elif [[ "$OS" == "macos" ]]; then
        echo -e "  Запуск:      sudo launchctl start com.infaton.$SERVICE_NAME"
        echo -e "  Остановка:   sudo launchctl stop com.infaton.$SERVICE_NAME"
        echo -e "  Логи:        tail -f $LOG_DIR/blather.log"
    fi
    echo -e ""
    echo -e "${BLUE}Конфигурация:${NC} $CONFIG_DIR/config.yaml"
    echo -e "${BLUE}Веб-интерфейс:${NC} http://localhost:$PORT"
    echo -e ""
    echo -e "${YELLOW}Важно:${NC} Отредактируйте $CONFIG_DIR/config.yaml для настройки внешних сервисов (Neo4j, Graphiti)"
    echo -e ""
}

# Главная функция
main() {
    echo -e "${BLUE}"
    echo "╔══════════════════════════════════════════════════════════╗"
    echo "║           ИНФАТОН BLATHER — Установщик v1.0.0            ║"
    echo "║         Платформа для разработки AI-приложений           ║"
    echo "╚══════════════════════════════════════════════════════════╝"
    echo -e "${NC}"
    
    check_root
    check_os
    check_dependencies
    create_user
    create_directories
    install_app
    build_binary
    generate_config
    setup_service
    health_check
    print_summary
}

# Запуск
main "$@"