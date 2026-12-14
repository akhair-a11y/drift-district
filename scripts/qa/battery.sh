#!/usr/bin/env bash
# QA battery: every QA tool once, three at a time, then a summary of anything found.
# bash scripts/qa/battery.sh [outdir] [seed]
OUT=${1:-/tmp/qa-battery}; SEED=${2:-1}
mkdir -p "$OUT"; rm -f "$OUT"/*.log
cd "$(dirname "$0")/../.."
run() { local name=$1; shift; ( timeout 1500 "$@" > "$OUT/$name.log" 2>&1; echo "EXIT $?" >> "$OUT/$name.log" ) ; }
export WARM=1
jobs_=(
  "monkeyA node --expose-gc scripts/qa/monkey.mjs $((SEED*3+1)) 8"
  "monkeyB node --expose-gc scripts/qa/monkey.mjs $((SEED*3+2)) 8"
  "monkeyC node --expose-gc scripts/qa/monkey.mjs $((SEED*3+3)) 8"
  "vfuzz node scripts/qa/vfuzz.mjs $SEED 12"
  "falls node scripts/qa/fall-fuzz.mjs $SEED 30"
  "police node scripts/qa/police-soak.mjs $SEED 8"
  "boom node --expose-gc scripts/qa/boom-storm.mjs 8"
  "gps node scripts/qa/gps-fuzz.mjs"
  "race node --expose-gc scripts/qa/race-fuzz.mjs $SEED 6"
  "wrestle node --expose-gc scripts/qa/wrestle-fuzz.mjs $SEED 5"
)
i=0
for j in "${jobs_[@]}"; do
  set -- $j; name=$1; shift
  run "$name" "$@" &
  i=$((i+1)); if (( i % 3 == 0 )); then wait; fi
done
wait
LAT=200 JIT=150 STALL=0.04 SECS=100 SEED=$SEED run net node scripts/qa/net-soak.mjs
echo "== QA battery summary ($OUT)"
for f in "$OUT"/*.log; do
  n=$(basename "$f" .log)
  ex=$(grep -c "EXCEPTION\|^exception\|exception:" "$f")
  last=$(grep -E "^seed|^cycles|routes in|^no issues|issue\(s\)|^EXIT" "$f" | tr '\n' ' ' | cut -c1-220)
  echo "$n: $last"
  grep -E "^  [a-z-]+ x[0-9]|^ISSUE|EXCEPTION" "$f" | head -8 | sed 's/^/    /'
done
