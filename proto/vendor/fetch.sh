#!/usr/bin/env bash
# Downloads the official OpenCV.js 4.12.0 build and checks its SHA-256.
# The file (10.9 MB) is kept out of git on purpose.
set -euo pipefail
cd "$(dirname "$0")"
url='https://docs.opencv.org/4.12.0/opencv.js'
want='c7d6967284acc7eb50897eeb4186690444396bbe834aeb7caf7a565285976829'
curl -fsSL "$url" -o opencv-4.12.0.js.tmp
got=$(shasum -a 256 opencv-4.12.0.js.tmp | cut -d' ' -f1)
if [ "$got" != "$want" ]; then echo "SHA-256 mismatch: $got" >&2; rm -f opencv-4.12.0.js.tmp; exit 1; fi
mv opencv-4.12.0.js.tmp opencv-4.12.0.js
echo "opencv-4.12.0.js OK ($want)"
