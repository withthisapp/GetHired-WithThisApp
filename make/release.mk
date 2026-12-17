BUMP ?= patch
export GET_HIRED_CHANNEL := $(value CHANNEL)
export GET_HIRED_CHANGESET_TARGET := $(value TARGET)
export GET_HIRED_CHANGESET_BUMP := $(value BUMP)
export GET_HIRED_CHANGESET_SUMMARY := $(value SUMMARY)

.PHONY: changeset version-dry-run version-packages
changeset:
	pnpm run changeset

version-dry-run:
	node scripts/release/version.ts plan

version-packages:
	pnpm run version:packages
