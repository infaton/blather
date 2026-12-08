# BLATHER — Self-hosted AI Agent Platform

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![Node.js](https://img.shields.io/badge/Node.js-20%2B-green.svg)](https://nodejs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.6-blue.svg)](https://www.typescriptlang.org/)
[![Mastra](https://img.shields.io/badge/Mastra-1.87-purple.svg)](https://mastra.ai/)

**BLATHER** — локальная платформа для работы с агентами на своей машине. Она держит данные в проекте, поднимает местный экран, запускает местную модель и даёт один вход через командную строку.

---

**Разработчик:** ООО «ИНФАТОН» (INFATON LLC)  
**Продукт:** BLATHER  
**Опубликовано от имени:** INFATON

---

## 🎯 Ключевые возможности

- **🧩 7 плагинов**: projects, worlds, memory, code-mode, brand, cabinet, login. Плагин подключает уже существующих агентов, воркфлоу и MCP и соблюдает порядок зависимостей
- **🖥 Местный экран**: React и Vite, шесть страниц — Dashboard, Projects, Worlds, Memory, Code Mode, Settings. Цифры берутся из местной тетради, пока `blather dev` слушает 127.0.0.1:3000. Это не сайт описания на GitHub Pages
- **⌨️ Командная строка**: commander.js. `init` создаёт местную тетрадь, `project` и `world` записывают в неё, `world run` спрашивает местную модель, `door` показывает три двери и не пишет в них, `approve yes` отмечает «да» человека и ничего не отправляет, `kit` проверяет модель, двери и память. `dev` поднимает местный адрес для экрана, `build` проверяет TypeScript, `build:binary` собирает программу через bun. Облачный выпуск в этой версии не делается
- **Модель**: по умолчанию `http://127.0.0.1:1234/v1` и `qwen/qwen4-35b-a3b`. Другой адрес задаётся `BLATHER_MODEL_URL` и `BLATHER_MODEL`. Четыре службы смотрят туда же. Чужой облачный адрес в них не прописан
- **Три двери**: пути задаются `BLATHER_DOOR_CHATMCP`, `BLATHER_DOOR_INDEVRA`, `BLATHER_DOOR_EVENTCODE`. Клиент говорит в одном окне. Запись и деньги ждут человека и в этой версии наружу не уходят
- **Память**: один местный файл `.blather/episodes.json`. Neo4j и Graphiti выключены
- **🤖 4 агента**: Project, World, Memory, Login
- **🔄 4 воркфлоу**: создание проектов, запуск миров, сравнение, вход
- **🔌 5 MCP серверов**: Project, World, Memory, Cabinet, Brand
- **🔌 2 MCP клиента**: Neo4j, Graphiti
- **🛠 Локальные tools**: WSJF, Obsidian, HTML-отчёты, очередь
- **⚡ Code Mode**: один вызов вместо длинной цепочки вызовов
- **💾 LibSQLStore**: сохранение в SQLite
- **📦 Отдельная программа**: сборка одной программой для Linux и для Mac с процессором Apple
- **📦 Установщик**: `bash scripts/install.sh`
- **🧪 Проверка качества**: TypeScript, vitest, Code Mode test script и локальный `kit`

## Что сейчас является главным

- это **локальный продукт**, а не облачный сервис;
- главный рабочий путь: `blather init` → `blather dev` → `cd web && npm run dev`;
- GitHub Pages сейчас показывает **описание проекта**, а не живой экран;
- релизные бинарники уже приложены к GitHub Release.

---

## 🏗 Архитектура

```
┌─────────────────────────────────────────────────────────────┐
│                         BLATHER                             │
├─────────────────────────────────────────────────────────────┤
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────────────┐  │
│  │   Agents    │  │  Workflows  │  │    Code Mode        │  │
│  │  (4 шт.)    │  │  (4 шт.)    │  │    (vm2 sandbox)    │  │
│  └──────┬──────┘  └──────┬──────┘  └──────────┬──────────┘  │
│         │                │                     │             │
│         └────────────────┼─────────────────────┘             │
│                          ▼                                   │
│              ┌─────────────────────────┐                     │
│              │      Code Mode Tool     │                     │
│              │   (единый entry point)  │                     │
│              └───────────┬────────────┘                     │
│                          ▼                                   │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────────┐  │
│  │ MCP Servers  │  │ MCP Clients  │  │ Local Tools      │  │
│  │  (5 шт.)     │  │  (2 шт.)     │  │  (12 шт.)        │  │
│  └──────────────┘  └──────────────┘  └──────────────────┘  │
│                          ▼                                   │
│              ┌─────────────────────────┐                     │
│              │     LibSQLStore         │                     │
│              │   (SQLite persistence)  │                     │
│              └─────────────────────────┘                     │
└─────────────────────────────────────────────────────────────┘
```

---

## 🚀 Быстрый старт

### Предварительные требования
- Node.js 20+
- bun (опционально, для сборки бинарника)
- Linux/macOS

### Установка

```bash
# Локально (рекомендуется)
git clone https://github.com/infaton/blather.git
cd blather
bash scripts/install.sh

# Онлайн установка (инфраструктура в разработке)
# curl -fsSL https://get.infaton.dev | bash
```

### Ручная установка

```bash
git clone https://github.com/infaton/blather.git
cd blather
npm install
npm run build:binary    # Сборка бинарника (требует bun)
npm run install:local   # Запуск инсталятора
```

---

## 📦 Команды

```bash
# Разработка
npm run dev              # Местный адрес http://127.0.0.1:3000 для экрана
npm run dev:studio       # Тот же адрес. Mastra Studio в эту версию не входит

# Сборка
npm run build            # Проверка TypeScript, без отдельной команды mastra
npm run build:binary     # Программа для текущей ОС (bun)
npm run build:binary:linux   # Программа для Linux
npm run build:binary:macos   # Программа для Mac с процессором Apple

# Местный экран
cd web && npm install && npm run dev

# Тестирование
npm run codemode:test    # Code Mode интеграционные тесты
npm run test             # Unit тесты

# Установка на эту машину
npm run install:local    # Локальная установка через инсталятор
npm run deploy           # Отказывается: облачный выпуск в эту версию не входит
```

---

## ⚙️ Конфигурация

После установки конфигурация находится в `/etc/blather/config.yaml`:

```yaml
app:
  name: "blather"
  version: "1.0.0"
  env: "production"
  port: 3000

database:
  type: "libsql"
  url: "file:/var/lib/blather/blather-memory.db"

external:
  neo4j:
    enabled: false
    uri: "bolt://localhost:7687"
  graphiti:
    enabled: false
    url: "http://localhost:8000"
```

---

## 🏗 Компоненты

### Агенты (4)
| Агент | Назначение |
|-------|------------|
| `projectAgent` | Управление проектами, версиями, материалами |
| `worldAgent` | Запуск миров (дискуссий), реплики, раунды |
| `memoryAgent` | Память: Neo4j, Graphiti, сравнение бэкендов |
| `loginAgent` | Аутентификация, сессии, защита API |

### Воркфлоу (4)
| Воркфлоу | Назначение |
|----------|------------|
| `projectCreation` | Создание проекта → очередь → публикация |
| `worldRun` | Запуск мира → память → экспорт → публикация |
| `comparison` | Сравнение runs/cases/projects/memory |
| `loginFlow` | Верификация → сессия → HTML страница входа |

### MCP Серверы (5)
| Сервер | Инструменты |
|--------|-------------|
| `project` | create/get/list projects, versions |
| `world` | run/get/list runs, replicas, export HTML |
| `memory` | store/search episodes, graphs, backends |
| `cabinet` | cases, runs, comparison, export |
| `brand` | logo, config, report header |

### MCP Клиенты (2)
| Клиент | Назначение |
|--------|------------|
| Neo4j | Cypher queries, episodes, graphs |
| Graphiti | Episodes, search, graphs, compare |

### Локальные Tools (12)
WSJF, Obsidian read/write, HTML отчёты, Queue management, SHA256, Brand config, Publish HTML

---

## 🔧 Code Mode

Единый `codemode` tool вместо 20+ отдельных tool calls:

```typescript
const result = await codemode.execute({
  code: `
    const project = await blather.tools.project.createProject({ name: "Test" });
    const queue = await blather.tools.readWorkQueue({});
    const html = await blather.tools.formatHtmlReport({ title: "Report", sections: [...] });
    await blather.tools.publishHtml({ html, folders: ['desktop', 'cabinet'] });
  `
});
```

**Преимущества:**
- 99% экономия токенов на сложных задачах
- Один round-trip вместо 20+
- Полный доступ к MCP servers/clients + local tools
- Изолированный vm2 sandbox

---

## 📦 Бинарник

```bash
# Сборка для текущей ОС
npm run build:binary

# Кросс-компиляция
npm run build:binary:linux   # Linux x64
npm run build:binary:macos   # macOS x64 (Apple Silicon)

# Результат: dist/blather (single binary, ~50MB)
./dist/blather
```

---

## 🐳 Деплой

### Systemd (Linux)
```bash
sudo systemctl start blather
sudo systemctl enable blather
sudo journalctl -u blather -f
```

### LaunchDaemon (macOS)
```bash
sudo launchctl start com.infaton.blather
tail -f /var/log/blather/blather.log
```

### Health Check
```bash
curl http://localhost:3000/health
```

---

## 📁 Структура проекта

```
blather/
├── src/
│   ├── agents/           # 4 агента
│   ├── workflows/        # 4 воркфлоу
│   ├── mcp/
│   │   ├── servers/      # 5 MCP серверов
│   │   └── clients/      # Neo4j, Graphiti
│   ├── tools/            # 12 локальных tools
│   ├── integrations/     # Code Mode
│   └── mastra.ts         # Конфигурация
├── scripts/
│   ├── install.sh        # Инсталятор
│   └── test-codemode.ts  # Тесты
├── dist/                 # Бинарник (после build)
├── package.json
├── LICENSE
└── README.md
```

---

## 🧪 Тестирование

```bash
# Code Mode интеграционные тесты (8 тестов)
npm run codemode:test

# Unit тесты
npm run test
```

---

## 📄 Лицензия

MIT License — см. файл [LICENSE](LICENSE)

```
MIT License

Copyright (c) 2026 INFATON

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction...
```

---

## 🤝 Участие в разработке

1. Fork репозитория
2. Создайте feature branch (`git checkout -b feature/amazing-feature`)
3. Commit изменения (`git commit -m 'Add amazing feature'`)
4. Push в branch (`git push origin feature/amazing-feature`)
5. Откройте Pull Request

---

## 📞 Поддержка

- Issues: [GitHub Issues](https://github.com/infaton/blather/issues)
- Discussions: [GitHub Discussions](https://github.com/infaton/blather/discussions)
- Email: support@infaton.ru

---

**BLATHER** — ваша собственная платформа для AI-агентов.  
Разработано **ООО «ИНФАТОН» (INFATON LLC)**.  
Опубликовано от имени **INFATON**.  

**Полный контроль. Никаких компромиссов.**
