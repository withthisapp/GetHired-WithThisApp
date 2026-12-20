.PHONY: compile test smoke benchmark validate lint format lint-fix lint-css check-boundaries check-workflows
compile test smoke benchmark validate lint format:
	pnpm run $@

lint-fix:
	pnpm run lint:fix

lint-css:
	pnpm run lint:css

check-boundaries:
	pnpm run check:boundaries

check-workflows:
	pnpm run check:workflows
