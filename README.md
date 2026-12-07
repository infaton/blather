# ИНФАТОН PALAVER — Self-hosted AI Agent Platform

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)
[![Node.js](https://img.shields.io/badge/Node.js-20%2B-green.svg)](https://nodejs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.6-blue.svg)](https://www.typescriptlang.org/)
[![Mastra](https://img.shields.io/badge/Mastra-1.87-purple.svg)](https://mastra.ai/)

**ИНФАТОН PALAVER** — полностью автономная (self-hosted) платформа для разработки и запуска AI-агентов. Полный контроль над данными, затратами и инфраструктурой. Никаких обязательных облачных зависимостей.

## 🎯 Ключевые возможности

- **🤖 4 агента**: Project, World, Memory, Login — готовые к работе агенты
- **🔄 4 воркфлоу**: Создание проектов, запуск миров, сравнение, вход — end-to-end циклы
- **🔌 5 MCP серверов**: Project, World, Memory, Cabinet, Brand — стандартный MCP протокол
- **🔌 2 MCP клиента**: Neo4j, Graphiti — графовые базы памяти в песочнице
- **🛠 12 локальных tools**: WSJF, Obsidian, HTML отчёты, Queue management и др.
- **⚡ Code Mode**: Один tool call вместо 20+, экономия 99% токенов на сложных задачах
- **💾 LibSQLStore**: SQLite персистентность с observability
- **📦 Standalone binary**: `bun build --compile` → single binary
- **📦 Инсталятор**: `bash install.sh` — автоустановка на Linux/macOS

## 🏗 Архитектура

```
┌─────────────────────────────────────────────────────────────┐
│                    ИНФАТОН PALAVER                          │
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

## 🚀 Быстрый старт

### Предварительные требования
- Node.js 20+
- bun (опционально, для сборки бинарника)
- Linux/macOS

### Установка одной командой

```bash
# Онлайн установка
curl -fsSL https://get.infaton.dev | bash

# Или локально (если клонировали репозиторий)
git clone https://github.com/infaton/palaver.git
cd palaver
bash scripts/install.sh
```

### Ручная установка

```bash
git clone https://github.com/infaton/palaver.git
cd palaver
npm install
npm run build:binary    # Сборка бинарника (требует bun)
npm run install:local   # Запуск инсталятора
```

## 📦 Команды

```bash
# Разработка
npm run dev              # Запуск dev сервера
npm run dev:studio       # Запуск с Mastra Studio UI

# Сборка
npm run build            # TypeScript build
npm run build:binary     # Бинарник для текущей ОС (bun)
npm run build:binary:linux   # Linux x64 бинарник
npm run build:binary:macos   # macOS x64 бинарник

# Тестирование
npm run codemode:test    # Code Mode интеграционные тесты
npm run test             # Unit тесты

# Деплой
npm run deploy           # Deploy на Cloudflare Workers
npm run install:local    # Локальная установка через инсталятор
```

## ⚙️ Конфигурация

После установки конфигурация находится в `/etc/palaver/config.yaml`:

```yaml
app:
  name: "palaver"
  version: "1.0.0"
  env: "production"
  port: 3000

database:
  type: "libsql"
  url: "file:/var/lib/palaver/palaver-memory.db"

external:
  neo4j:
    enabled: false
    uri: "bolt://localhost:7687"
  graphiti:
    enabled: false
    url: "http://localhost:8000"
```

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
WSJF, Obsidian read/write, HTML reports, Queue management, SHA256, Brand config, Publish HTML

## 🔧 Code Mode

Единый `codemode` tool вместо 20+ отдельных tool calls:

```typescript
const result = await codemode.execute({
  code: `
    const project = await palaver.tools.project.createProject({ name: "Test" });
    const queue = await palaver.tools.readWorkQueue({});
    const html = await palaver.tools.formatHtmlReport({ title: "Report", sections: [...] });
    await palaver.tools.publishHtml({ html, folders: ['desktop', 'cabinet'] });
  `
});
```

**Преимущества:**
- 99% экономия токенов на сложных задачах
- Один round-trip вместо 20+
- Полный доступ к MCP servers/clients + local tools
- Изолированный vm2 sandbox

## 📦 Бинарник

```bash
# Сборка для текущей ОС
npm run build:binary

# Кросс-компиляция
npm run build:binary:linux   # Linux x64
npm run build:binary:macos   # macOS x64 (Apple Silicon)

# Результат: dist/palaver (single binary, ~50MB)
./dist/palaver
```

## 🐳 Деплой

### Systemd (Linux)
```bash
sudo systemctl start palaver
sudo systemctl enable palaver
sudo journalctl -u palaver -f
```

### LaunchDaemon (macOS)
```bash
sudo launchctl start com.infaton.palaver
tail -f /var/log/palaver/palaver.log
```

### Health Check
```bash
curl http://localhost:3000/health
```

## 📁 Структура проекта

```
palaver/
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

## 🧪 Тестирование

```bash
# Code Mode интеграционные тесты (8 тестов)
npm run codemode:test

# Unit тесты
npm run test
```

## 📄 Лицензия

MIT License — см. файл [LICENSE](LICENSE)

```
MIT License

Copyright (c) 2026 INFATON

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction...
```

## 🤝 Участие в разработке

1. Fork репозитория
2. Создайте feature branch (`git checkout -b feature/amazing-feature`)
3. Commit изменения (`git commit -m 'Add amazing feature'`)
4. Push в branch (`git push origin feature/amazing-feature`)
5. Откройте Pull Request

## 📞 Поддержка

- Issues: [GitHub Issues](https://github.com/infaton/palaver/issues)
- Discussions: [GitHub Discussions](https://github.com/infaton/palaver/discussions)
- Email: support@infaton.ru

---

**ИНФАТОН PALAVER** — ваша собственная платформа для AI-агентов. Полный контроль. Никаких компромиссов.