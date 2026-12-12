# syntax=docker/dockerfile:1

FROM rust:1.100.1-alpine3.25 AS build
RUN apk add --no-cache musl-dev
WORKDIR /src/apps/api-rs
COPY apps/api-rs/Cargo.toml apps/api-rs/Cargo.lock ./
COPY apps/api-rs/src ./src
RUN --mount=type=cache,target=/usr/local/cargo/registry,sharing=locked \
    --mount=type=cache,target=/src/apps/api-rs/target,sharing=locked \
    cargo build --release --locked && \
    cp target/release/imyemail-api-rs /out-imyemail-api-rs

FROM alpine:3.25.0
ARG APP_VERSION="dev"
RUN apk upgrade --no-cache && apk add --no-cache ca-certificates tzdata
COPY --from=build /out-imyemail-api-rs /usr/local/bin/imyemail-api-rs
ENV IMYEMAIL_RUST_ADDR=0.0.0.0:8081
EXPOSE 8081
USER 65532:65532
HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:8081/healthz || exit 1
STOPSIGNAL SIGTERM
CMD ["imyemail-api-rs"]
