#!/bin/sh
# Runs the test suite.
# With full Xcode installed, plain `swift test` runs both the XCTest and Swift Testing suites.
# With only Command Line Tools (no XCTest module), point SwiftPM at the bundled Testing.framework.
cd "$(dirname "$0")"
if xcodebuild -version >/dev/null 2>&1; then
  exec swift test "$@"
fi
F=/Library/Developer/CommandLineTools/Library/Developer/Frameworks
L=/Library/Developer/CommandLineTools/Library/Developer/usr/lib
exec swift test -Xswiftc -F -Xswiftc "$F" -Xlinker -F -Xlinker "$F" \
  -Xlinker -rpath -Xlinker "$F" -Xlinker -rpath -Xlinker "$L" "$@"
