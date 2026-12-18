#!/usr/bin/env bash
# Build the BugText app bundle and DMG, signed with the stable local identity
# "BugText Local Dev" (see scripts/make-local-signing-cert.sh and
# scripts/signing-identity.sh). Every build handed out must use this: macOS ties
# Keychain trust to a stable signature. The certificate has no Team ID, so macOS
# still ties "Always Allow" to the exact build: each new build asks once for the
# login password before reading a saved API key (accepted by the owner 2026-11-23).
# The identity keeps the signature verifiable; it does not remove that prompt. An
# ad hoc signature is no better and is never handed out.
#
# Nothing here is notarized: without a Developer ID, a downloaded DMG always
# needs Open Anyway on another Mac. The DMG gets a "Read Me First.txt" that says
# so and gives the steps.
#
# Run as `npm run build:app`. Extra arguments go to `tauri build`, for example
# `npm run build:app -- --bundles app`. Without the identity the build stops;
# set BUGTEXT_ALLOW_ADHOC=1 for a local ad hoc build that is never handed out.
# Set CODESIGN_IDENTITY to sign with another identity (a future Developer ID).
set -euo pipefail

cd "$(dirname "$0")/.."
# shellcheck source=signing-identity.sh
source scripts/signing-identity.sh

# Never notarize, and never let a stray environment pick the identity: Tauri
# notarizes when Apple ID or API key variables are set, and imports a
# certificate from APPLE_CERTIFICATE.
unset APPLE_SIGNING_IDENTITY APPLE_CERTIFICATE APPLE_CERTIFICATE_PASSWORD \
    APPLE_ID APPLE_PASSWORD APPLE_TEAM_ID APPLE_API_KEY APPLE_API_ISSUER APPLE_API_KEY_PATH

IDENTITY="$(bugtext_signing_identity)"
if [ -n "$IDENTITY" ]; then
    export APPLE_SIGNING_IDENTITY="$IDENTITY"
elif [ "${BUGTEXT_ALLOW_ADHOC:-}" = "1" ]; then
    echo "No '$BUGTEXT_LOCAL_IDENTITY' identity: building ad hoc signed (BUGTEXT_ALLOW_ADHOC=1). Do not hand this build out." >&2
else
    echo "No '$BUGTEXT_LOCAL_IDENTITY' code-signing identity. Run scripts/make-local-signing-cert.sh once, or set BUGTEXT_ALLOW_ADHOC=1 for a local-only build." >&2
    exit 1
fi

npm run tauri -- build "$@"

APP="src-tauri/target/release/bundle/macos/BugText.app"
[ -d "$APP" ] || exit 0

# Authority of one signed item, or nothing when it is ad hoc or unsigned.
# Read into a variable first: `codesign | grep -q` under pipefail can fail
# through SIGPIPE. Only -dvv (not -dv) prints Authority lines.
authority_of() {
    local signature
    signature="$(codesign -dvv "$1" 2>&1 || true)"
    sed -n '/^Authority=/{s///p;q;}' <<< "$signature"
}

if [ -n "$IDENTITY" ]; then
    if [ "$(authority_of "$APP")" != "$IDENTITY" ]; then
        echo "$APP is not signed by '$IDENTITY'." >&2
        exit 1
    fi
    REQUIREMENT="$(codesign -d -r- "$APP" 2>&1 || true)"
    if ! grep -q 'certificate leaf = H"' <<< "$REQUIREMENT" \
        && ! grep -q 'anchor apple generic' <<< "$REQUIREMENT"; then
        echo "$APP: designated requirement does not pin a certificate:" >&2
        printf '%s\n' "$REQUIREMENT" >&2
        exit 1
    fi
    # Nested code (helpers, dylibs, frameworks, XPC services) must carry the same
    # identity: under the hardened runtime, library validation rejects code
    # signed by another one. Tauri signs nested code inside-out before the app.
    NESTED_BAD=0
    while IFS= read -r -d '' ITEM; do
        if [ -f "$ITEM" ] && [[ "$ITEM" != *.dylib ]]; then
            KIND="$(file -b "$ITEM" 2> /dev/null || true)"
            [[ "$KIND" == *Mach-O* ]] || continue
        fi
        if [ "$(authority_of "$ITEM")" != "$IDENTITY" ]; then
            echo "Nested code not signed by '$IDENTITY': $ITEM" >&2
            NESTED_BAD=1
        fi
    done < <(find "$APP/Contents" -mindepth 1 \
        \( -name '*.dylib' -o -name '*.framework' -o -name '*.xpc' -o -name '*.app' -o -name '*.appex' \
        -o \( -type f -perm -u+x ! -path "$APP/Contents/MacOS/*" \) \) -print0)
    [ "$NESTED_BAD" = 0 ] || exit 1
    codesign --verify --strict --deep "$APP"
fi

if [ -n "$IDENTITY" ] && [ "$IDENTITY" = "$BUGTEXT_LOCAL_IDENTITY" ]; then
    SIGNED_AS="self-signed with the local certificate \"$IDENTITY\" (not an Apple Developer ID)"
elif [ -n "$IDENTITY" ]; then
    SIGNED_AS="signed with \"$IDENTITY\""
else
    SIGNED_AS="ad hoc signed (no certificate; macOS treats every build as a new app)"
fi

README_TEXT="BugText - Read Me First

How this copy is signed
  ${SIGNED_AS}.
  It is NOT notarized by Apple.

Because of that, macOS blocks the first launch on a Mac that downloaded it
(\"BugText\" Not Opened). This is expected. To open it:

1. Drag BugText onto Applications.
2. Open BugText once. When macOS says it was not opened, click Done.
3. Open System Settings > Privacy & Security.
4. Scroll down and click Open Anyway next to BugText, then enter your password.

Or, in Terminal:
    xattr -dr com.apple.quarantine /Applications/BugText.app
then open BugText again.

You only need to do this once per downloaded version.
"

# Add "Read Me First.txt" to the DMG Tauri made: convert to read-write, copy the
# file in, convert back. The mount is hidden from Finder (-nobrowse).
shopt -s nullglob
DMGS=(src-tauri/target/release/bundle/dmg/*.dmg)
shopt -u nullglob
for DMG in "${DMGS[@]}"; do
    WORK="$(mktemp -d)"
    hdiutil convert "$DMG" -format UDRW -o "$WORK/rw.dmg" -quiet
    # Grow the volume by 4 MB (8192 sectors) so the text file fits.
    LIMITS="$(hdiutil resize -limits "$WORK/rw.dmg")"
    CURRENT_SECTORS="$(awk 'NF >= 3 { print $2; exit }' <<< "$LIMITS")"
    hdiutil resize -sectors "$((CURRENT_SECTORS + 8192))" "$WORK/rw.dmg" -quiet
    mkdir "$WORK/mnt"
    hdiutil attach "$WORK/rw.dmg" -nobrowse -noautoopen -noverify -mountpoint "$WORK/mnt" -quiet
    printf '%s' "$README_TEXT" > "$WORK/mnt/Read Me First.txt"
    hdiutil detach "$WORK/mnt" -quiet
    hdiutil convert "$WORK/rw.dmg" -format UDZO -imagekey zlib-level=9 -o "$WORK/final.dmg" -quiet
    mv -f "$WORK/final.dmg" "$DMG"
    # Rewriting the image dropped the signature Tauri gave the DMG; sign it again.
    if [ -n "$IDENTITY" ]; then
        codesign --force --sign "$IDENTITY" "$DMG"
    fi
    rm -rf "$WORK" # SAFE: removes only the mktemp scratch directory made above
done

echo
echo "Built $APP"
echo "  Signature: ${SIGNED_AS}."
echo "  Not notarized: on another Mac the first launch needs Open Anyway"
echo "  (System Settings > Privacy & Security) or xattr -dr com.apple.quarantine."
if [ -n "$IDENTITY" ]; then
    codesign -d -r- "$APP" 2>&1 | sed -n 's/^designated => /  Designated requirement: /p' || true
fi
for DMG in "${DMGS[@]}"; do
    echo "  DMG: $DMG (with Read Me First.txt)"
done
