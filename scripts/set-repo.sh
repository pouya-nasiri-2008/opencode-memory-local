#!/usr/bin/env sh
# Replace the YOUR_GITHUB_USER placeholder with a real GitHub owner name.
# Usage: ./scripts/set-repo.sh <github-username>
set -eu

if [ "$#" -ne 1 ]; then
  echo "usage: $0 <github-username>" >&2
  exit 1
fi

user="$1"
case "$user" in
  *[!A-Za-z0-9-]* | "")
    echo "error: GitHub usernames contain only letters, digits and dashes" >&2
    exit 1
    ;;
esac

root=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
cd "$root"

for file in package.json README.md README.fa.md; do
  if grep -q "YOUR_GITHUB_USER" "$file"; then
    tmp=$(mktemp)
    sed "s/YOUR_GITHUB_USER/$user/g" "$file" > "$tmp"
    mv "$tmp" "$file"
    echo "updated $file"
  fi
done
