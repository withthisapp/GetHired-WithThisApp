.PHONY: help
help:
	@printf '%s\n' \
	  'Development    install  dev  build' \
	  'Checks         compile  test  validate  smoke (desktop display required)' \
	  'Organization   organize  sort  sort-all  sort-dependencies  sort-workspace  comment  refresh-cloc  cloc' \
	  'Dependencies   depcheck  update-dependencies  update-all  ud  iud' \
	  'Release        changeset [BUMP=patch SUMMARY="..."]  version-dry-run  version-packages' \
	  'Unconfigured   update-self  update-actions'
