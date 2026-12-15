#!/usr/bin/env bash
# Hash of the code at a commit (default HEAD): every tracked file except docs/ and *.md, the same files the
# workflows ignore. Equal hashes mean the same code, so checks that passed for one need not run again for the other.
set -euo pipefail
git ls-tree -r "${1:-HEAD}" | awk -F'\t' '$2 !~ /^docs\// && $2 !~ /\.md$/' | sha256sum | cut -c1-40
