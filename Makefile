.PHONY : format test
format:
	prettier "**/*.md" --write

test:
	node --test "_posts/**/*.test.js"
