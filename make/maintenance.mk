ORGANIZERS := organize sort sort-all sort-workspace sort-dependencies comment refresh-cloc cloc
UPDATES := update-all update-dependencies ud iud
.PHONY: $(ORGANIZERS) $(UPDATES) depcheck update-self update-actions

$(ORGANIZERS):
	pnpm run $@ $(ARGS)

depcheck:
	pnpm run depcheck

$(UPDATES):
ifeq ($(strip $(ARGS)),--dry-run)
	@node -p "require('./package.json').scripts['$@']"
else ifneq ($(strip $(ARGS)),)
	$(error Expected no arguments or ARGS=--dry-run)
else
	pnpm run $@
endif

update-self update-actions:
	$(error $@ is unconfigured. Review the pnpm pin manually. No GitHub Actions are configured)
