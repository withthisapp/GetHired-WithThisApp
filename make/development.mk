.PHONY: install dev build package dist
install:
	pnpm install --frozen-lockfile
	pnpm --filter @get-hired/desktop exec install-electron

dev build package dist:
	pnpm run $@
