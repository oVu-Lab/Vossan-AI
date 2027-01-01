#!/usr/bin/env node
// Compatibility entry point. The production gate owns the static import graph,
// gzip settings, 180 KiB ceiling and dynamic code scan.
import '../scripts/check-bundle-budget.mjs';
