#!/usr/bin/env bash
#
# Responsibilities: Download, verify, and run the Codacy Coverage Reporter.
# Contracts: Reads coverage/lcov.info from the repository root and authenticates with CODACY_PROJECT_TOKEN.
# Constraints: Runs on the Linux CI runner with Bash, curl, and sha256sum. A failed download or checksum stops the upload.
set -euo pipefail

if [[ -z "${CODACY_PROJECT_TOKEN:-}" ]]; then
  echo "::error::Set the CODACY_PROJECT_TOKEN repository secret to upload coverage."
  exit 1
fi

reporter="$RUNNER_TEMP/codacy-coverage-reporter"
curl --fail --silent --show-error --location --proto '=https' --proto-redir '=https' \
  --output "$reporter" \
  https://github.com/codacy/codacy-coverage-reporter/releases/download/14.1.3/codacy-coverage-reporter-linux
# SHA-256 digest of the Linux binary published in the GitHub release.
printf '%s  %s\n' '15c5f052207d27b8501ab5d5910c68c206ea70b0157ee1725132780530580875' "$reporter" | sha256sum --check
chmod +x "$reporter"
"$reporter" report -r coverage/lcov.info
