#!/usr/bin/env bash
# Copy-rule gate. Fails the build if the site ever claims a saving from sharing
# freight, or if the required pitch copy goes missing.
set -uo pipefail
cd "$(dirname "$0")/.."

fail=0

echo "== banned saving claims =="
if grep -rniE "you save|savings|save on|shared (lagos|delivery|freight)|sharing saves|consolidat[a-z]* (saving|save)|cheaper together|split the (freight|cost)|divide the (freight|cost)|each customer pays|per person" src; then
  echo "FAIL: banned saving claim found above"
  fail=1
else
  echo "CLEAN: no banned saving claims"
fi

echo
echo "== required pitch copy =="
check() {
  if grep -rqF "$1" src; then
    echo "  ok   $1"
  else
    echo "  MISSING  $1"
    fail=1
  fi
}
check "real item price, your real weight"
check "no surprise duty"
check "never ask you to pay a different account"
check "Echan Mall account only"
check "cargobst.com"

echo
echo "== price breakdown always adds up =="
if grep -rqF "itemsTotal + serviceTotal + shippingTotal + courier" src/lib/pricing.js; then
  echo "  ok   total = items + service + shipping + courier"
else
  echo "  MISSING  total formula"
  fail=1
fi

echo
if [ "$fail" -eq 0 ]; then
  echo "COPY GATE PASSED"
else
  echo "COPY GATE FAILED"
fi
exit "$fail"
