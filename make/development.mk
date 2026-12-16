.PHONY: install dev build
install:
	pnpm install --frozen-lockfile
	pnpm --filter @get-hired/desktop exec install-electron

dev build:
	pnpm run $@
