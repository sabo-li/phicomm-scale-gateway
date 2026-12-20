#!/usr/bin/env sh
set -eu
cd "$(dirname "$0")"
cargo build --release
ls -lh target/release/phicomm-scale-gateway target/release/phicomm-scale-setup
