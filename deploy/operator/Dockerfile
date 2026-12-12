# syntax=docker/dockerfile:1

FROM rust:1.100.1-alpine3.25 AS build
WORKDIR /src
RUN apk add --no-cache musl-dev
COPY apps/manager/Cargo.toml apps/manager/Cargo.lock ./
COPY apps/manager/src ./src
COPY deploy/docker-compose.yml /deploy/docker-compose.yml
COPY deploy/.env.example /deploy/.env.example
RUN --mount=type=cache,target=/usr/local/cargo/registry,sharing=locked \
    --mount=type=cache,target=/src/target,sharing=locked \
    cargo build --release --locked && \
    install -m 0755 /src/target/release/imyemail /out-imyemail

FROM alpine:3.25.0 AS runtime
ARG APP_VERSION="dev"
RUN apk upgrade --no-cache && apk add --no-cache ca-certificates docker-cli docker-cli-compose
USER root
ENTRYPOINT ["/usr/local/bin/imyemail"]
CMD ["serve-operator"]

# Reuse the native, verified release executable for each published platform.
FROM runtime AS packaged
ARG TARGETARCH
COPY --chmod=0755 manager-dist/imyemail-linux-${TARGETARCH} /usr/local/bin/imyemail

FROM runtime AS local
COPY --from=build /out-imyemail /usr/local/bin/imyemail
