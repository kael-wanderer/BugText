# Sourced by the build and run scripts: picks the code-signing identity for
# local BugText builds. Not run on its own.
#
# Order:
#   1. CODESIGN_IDENTITY, when set (for a future Developer ID). It must name a
#      valid identity in the keychain, exactly.
#   2. The self-signed "BugText Local Dev" identity (scripts/make-local-signing-cert.sh).
#      Its designated requirement is the bundle id plus the certificate's leaf
#      hash, so it stays the same across rebuilds and macOS keeps Keychain and
#      privacy grants.
#   3. Nothing: the caller falls back to an ad hoc signature, which changes on
#      every build.
#
# Identities whose name starts with "Apple Development:" are refused: their
# name carries the account's email into every signature, and Gatekeeper on
# other Macs rejects them like an ad hoc signature.

BUGTEXT_LOCAL_IDENTITY="BugText Local Dev"

# True when a valid code-signing identity has exactly this name.
# The list is read into a variable first: with pipefail, `security | grep -q`
# can fail through SIGPIPE when grep exits before security finishes writing.
bugtext_has_identity() {
    local list
    list="$(security find-identity -v -p codesigning 2> /dev/null || true)"
    grep -qF "\"$1\"" <<< "$list"
}

# Prints the identity to sign with, or nothing for ad hoc. Returns 1 when
# CODESIGN_IDENTITY is set but unusable.
bugtext_signing_identity() {
    local override="${CODESIGN_IDENTITY:-}"
    if [ -n "$override" ]; then
        case "$override" in
            "Apple Development:"*)
                echo "CODESIGN_IDENTITY: refusing an Apple Development identity (it puts the account's email into the signature)." >&2
                return 1
                ;;
        esac
        if ! bugtext_has_identity "$override"; then
            echo "CODESIGN_IDENTITY: no valid code-signing identity named '$override'." >&2
            return 1
        fi
        printf '%s\n' "$override"
        return 0
    fi
    if bugtext_has_identity "$BUGTEXT_LOCAL_IDENTITY"; then
        printf '%s\n' "$BUGTEXT_LOCAL_IDENTITY"
    fi
}
