#!/usr/bin/env bash
# Cargo runner for debug builds (see src-tauri/.cargo/config.toml). Signs the
# debug binary with the local signing identity (scripts/signing-identity.sh),
# under the same bundle identifier as the release build, so Keychain "Always
# Allow" applies to dev runs too. Without the identity the binary keeps the
# linker's ad hoc signature.
set -euo pipefail

BIN="$1"
shift

# shellcheck source=signing-identity.sh
source "$(dirname "$0")/signing-identity.sh"

IDENTITY="$(bugtext_signing_identity)"
if [ -n "$IDENTITY" ]; then
    codesign --force --sign "$IDENTITY" --identifier com.kael.bugtext "$BIN"
fi

exec "$BIN" "$@"
