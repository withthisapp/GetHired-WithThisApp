.PHONY: help
help:
	@printf '%s\n' \
	  'Development    install  dev  build  package  dist  website  build-website' \
	  'Checks         compile  lint  test  validate  smoke  test-ai  test-application FORM_URL=... (desktop display required)' \
	  'Quality        format  lint-fix  lint-css  check-boundaries  check-workflows' \
	  'Organization   organize  sort  sort-all  sort-dependencies  sort-workspace  comment  refresh-cloc  cloc' \
	  'Dependencies   depcheck  update-dependencies  update-all  update-self  update-actions  ud  iud' \
	  'Release        changeset [BUMP=patch SUMMARY="..."]  version-dry-run  version-packages [CHANNEL=beta|stable]'
