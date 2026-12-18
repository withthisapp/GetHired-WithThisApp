ORGANIZERS := organize sort sort-all sort-workspace sort-dependencies comment refresh-cloc cloc
UPDATES := update-all update-dependencies update-self update-actions ud iud
.PHONY: $(ORGANIZERS) $(UPDATES) depcheck

$(ORGANIZERS) $(UPDATES):
	pnpm run $@ $(ARGS)

depcheck:
	pnpm run depcheck
