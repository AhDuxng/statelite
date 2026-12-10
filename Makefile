.PHONY: dev test lint gen migrate media images netem-test

dev:
	docker compose -f deploy/dev/docker-compose.yml up -d

test:
	cd server && go test ./...
	pnpm -r test
	python3 -I tools/netem/test_trace.py

lint:
	cd server && go vet ./... && test -z "$$(gofmt -l .)"
	pnpm -r lint

gen:
	pnpm gen

migrate:
	docker compose -f deploy/dev/docker-compose.yml run --rm --entrypoint stlctl api migrate up

media:
	data/media/build.sh

images:
	@test -n "$(TAG)" || (echo "usage: make images TAG=..." && exit 1)
	for t in api worker node; do docker buildx build --platform linux/amd64 --build-arg VERSION=$(TAG) -f server/Dockerfile --target $$t -t statelite-$$t:$(TAG) --load . || exit 1; done
	pnpm --filter web build
	docker buildx build --platform linux/amd64 -t statelite-web:$(TAG) --load apps/web

netem-test:
	tools/netem/build.sh
	sudo tools/netem/dist/run.sh $(ARGS)
