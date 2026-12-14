# syntax=docker/dockerfile:1.7
# Build context: repository root. Targets: api (includes stlctl), worker, node.
FROM --platform=$BUILDPLATFORM golang:1.26-alpine AS build
ARG TARGETOS=linux
ARG TARGETARCH=amd64
ARG VERSION=dev
WORKDIR /src/server
COPY server/go.mod server/go.sum ./
RUN --mount=type=cache,target=/go/pkg/mod go mod download
COPY server/ ./
RUN --mount=type=cache,target=/go/pkg/mod --mount=type=cache,target=/root/.cache/go-build \
    for cmd in api worker node stlctl; do \
      CGO_ENABLED=0 GOOS=$TARGETOS GOARCH=$TARGETARCH go build -trimpath -ldflags "-s -w -X main.version=$VERSION" -o /out/$cmd ./cmd/$cmd || exit 1; \
    done

FROM alpine:3.22 AS base
RUN apk add --no-cache ca-certificates tzdata && adduser -D -u 10001 statelite
ENV TZ=Asia/Ho_Chi_Minh

FROM base AS api
COPY --from=build /out/api /usr/local/bin/stl-api
COPY --from=build /out/stlctl /usr/local/bin/stlctl
COPY config/ /etc/statelite/
COPY data/provinces/vn-34.geojson data/geo/ne_10m_admin_0_countries_vnm.geojson /opt/statelite/geo/
COPY server/testdata/geofeed/ /opt/statelite/testdata/geofeed/
USER statelite
EXPOSE 8080
ENTRYPOINT ["stl-api"]

FROM base AS worker
COPY --from=build /out/worker /usr/local/bin/stl-worker
COPY --from=build /out/stlctl /usr/local/bin/stlctl
RUN mkdir -p /srv/public-data && chown statelite /srv/public-data
USER statelite
ENTRYPOINT ["stl-worker"]

# The node runs as root so it can read the certbot private key mounted read-only; it binds an unprivileged port.
FROM base AS node
COPY --from=build /out/node /usr/local/bin/stl-node
COPY config/starlink-as14593.txt /etc/statelite/starlink-as14593.txt
ENTRYPOINT ["stl-node"]
