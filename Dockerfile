# SPDX-License-Identifier: AGPL-3.0-only
# Copyright (C) 2026 lifan-builds and contributors. Perks Reminder; Section 7 attribution terms in ATTRIBUTION.md.
FROM node:22-slim

WORKDIR /app
ENV DISABLE_AUTOUPDATER=1

COPY package.json package-lock.json tsconfig.json ./
COPY packages/core ./packages/core
COPY packages/local-mcp ./packages/local-mcp

RUN npm ci && npm run build

ENTRYPOINT ["node", "/app/packages/local-mcp/dist/cli.js", "mcp"]
