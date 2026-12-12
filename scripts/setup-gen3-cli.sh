#!/usr/bin/env bash
# GitHub runner images can ship an AWS CLI that predates Amplify Gen 3.
set -euo pipefail
dir=$(mktemp -d "${RUNNER_TEMP:?}/gen3-cli.XXXXXXXX")
cd "$dir"
version=2.43.7
checksum=392c068dbe744158b8d78b799d45ce2cab314718a59c52ca87f1a023351260c7
curl --fail --silent --show-error --retry 3 \
  "https://awscli.amazonaws.com/awscli-exe-linux-x86_64-$version.zip" -o aws.zip
echo "$checksum  aws.zip" | sha256sum --check
unzip -q aws.zip
./aws/install --install-dir "$dir/cli" --bin-dir "$dir/bin"
echo "$dir/bin" >> "$GITHUB_PATH"
