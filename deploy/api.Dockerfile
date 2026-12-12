# syntax=docker/dockerfile:1

FROM golang:1.27.5-trixie AS build
WORKDIR /src/apps/api
ARG GOPROXY="https://proxy.golang.org,direct"
ENV GOPROXY=${GOPROXY}
COPY apps/api/go.mod apps/api/go.sum ./
RUN --mount=type=cache,target=/go/pkg/mod \
    go mod download
COPY apps/api ./
ARG APP_VERSION="dev"
ARG APP_COMMIT=""
RUN --mount=type=cache,target=/go/pkg/mod \
    --mount=type=cache,target=/root/.cache/go-build \
    mkdir -p /out && \
    CGO_ENABLED=0 GOOS=linux go build -trimpath \
      -ldflags "-s -w -X imyemail-api/internal/app.BuildVersion=${APP_VERSION} -X imyemail-api/internal/app.BuildCommit=${APP_COMMIT}" \
      -o /out/imyemail-api ./cmd/server

FROM alpine:3.25.0
ARG APP_VERSION="dev"
RUN apk upgrade --no-cache && apk add --no-cache ca-certificates tzdata
WORKDIR /app
COPY --from=build /out/imyemail-api /usr/local/bin/imyemail-api
EXPOSE 8080 465 587
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:8080/healthz || exit 1
STOPSIGNAL SIGTERM
CMD ["imyemail-api"]
