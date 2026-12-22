.PHONY: test-ai test-application compile test smoke validate lint format lint-fix lint-css check-boundaries check-workflows
compile test smoke validate lint format:
	pnpm run $@

lint-fix:
	pnpm run lint:fix

lint-css:
	pnpm run lint:css

check-boundaries:
	pnpm run check:boundaries

check-workflows:
	pnpm run check:workflows

test-ai:
	pnpm --filter @get-hired/desktop run test-ai

test-application:
	pnpm --filter @get-hired/desktop run build
	pnpm --filter @get-hired/desktop run test-ai --application
