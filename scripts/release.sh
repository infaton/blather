#!/usr/bin/env bash
# BLATHER Release Script
# Usage: ./scripts/release.sh v1.0.0

set -euo pipefail

VERSION="${1:-}"
if [[ -z "$VERSION" ]]; then
    echo "Usage: $0 <version>"
    echo "Example: $0 v1.0.0"
    exit 1
fi

if [[ ! "$VERSION" =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]]; then
    echo "Error: Version must be in format vX.Y.Z (e.g., v1.0.0)"
    exit 1
fi

set -x

# Ensure we're on main branch
git checkout main
git pull origin main

# Run tests
echo "Running tests..."
npm run codemode:test

# Build binaries
echo "Building Linux binary..."
npm run build:binary:linux

echo "Building macOS binary..."
npm run build:binary:macos

# Verify binaries
ls -la dist/

# Create tag
git tag -a "$VERSION" -m "Release $VERSION"
git push origin "$VERSION"

# Create GitHub Release (requires gh CLI)
if command -v gh &> /dev/null; then
    echo "Creating GitHub Release..."
    gh release create "$VERSION" \
        dist/blather-linux \
        dist/blather-macos \
        --title "BLATHER $VERSION" \
        --notes "Release $VERSION - Self-hosted AI Agent Platform"
else
    echo "GitHub CLI (gh) not found. Create release manually at:"
    echo "https://github.com/infaton/blather/releases/new?tag=$VERSION"
    echo "Attach files: dist/blather-linux, dist/blather-macos"
fi

echo "Release $VERSION complete!"