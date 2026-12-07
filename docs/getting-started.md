# Getting Started

## Prerequisites

- Node.js 20+
- bun (optional, for binary builds)
- Linux or macOS

## Installation

### One-line install (recommended)

```bash
curl -fsSL https://get.infaton.dev | bash
```

### Manual installation

```bash
git clone https://github.com/infaton/blather.git
cd blather
npm install
npm run build:binary    # Optional: build standalone binary
bash scripts/install.sh
```

## Post-installation

1. Edit `/etc/blather/config.yaml` to configure:
   - Neo4j connection (optional)
   - Graphiti connection (optional)
   - Port, JWT secrets, etc.

2. Start the service:
   ```bash
   # Linux
   sudo systemctl start blather
   sudo systemctl enable blather

   # macOS
   sudo launchctl start com.infaton.blather
   ```

3. Open http://localhost:3000

## First Steps

1. Open http://localhost:3000
2. Login with default credentials (admin / palaver2026)
3. Create your first project
4. Add materials and configure agents
5. Run your first world