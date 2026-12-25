.PHONY: install dev build package dist website build-website
install:
	pnpm install --frozen-lockfile
	pnpm --filter @get-hired/desktop exec install-electron

dev build package dist website build-website:
	pnpm run $@
