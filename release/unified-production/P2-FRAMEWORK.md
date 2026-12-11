# P2 framework compatibility and dependency audit

Prepared on 2026-12-10, baseline ee1294c. Run as normal owner, without sudo:

    cd ~/Apps/sports-picker
    bash -n release/unified-production/framework-audit.sh
    bash release/unified-production/framework-audit.sh

Uses existing local node:22-slim image ID, refuses changed tracked sources or wrong checkpoint. No pulls, published ports, proxy changes, service replacement, Git mutation, auth credential access, API calls to sports providers, or strategy modifications. Networked disposable dependency containers mount only staged files and use the public npm registry; network egress is not firewall-restricted. Lifecycle scripts are disabled. Offline build and smoke containers have no network. The smoke uses throwaway credentials and existing read-only archives/projection, not the owner password. Docker scratch containers are resource bounded; failure is a blocker, not a reason to bypass protections. Existing public and unified releases retain their original manifests.

Exact candidate: Next 16.5.1 (npm latest metadata verified), React 19.3.1 (verified), React DOM 19.3.1 (must confirm exact version and peer metadata via npm view on host). Retain PostCSS override and Tailwind 3, use next build --webpack to avoid changing bundler concurrently. Node 22 meets minimum Next 16 runtime. Next 16 removes synchronous request APIs, so build/typecheck and smoke determine compatibility. No codemod automatically edits original source. Failure requires reviewed staging-only fix and new test. The candidate lock is generated in scratch and retained as evidence, not installed into the existing repository.

Evidence in ~/.local/share/sports-picker-framework-audit/p2-*/ (private): source manifest, base image ID, Git hash, runtime versions, exact npm metadata, baseline and candidate package/lock, full and runtime npm audit JSON, CycloneDX SBOM, build and smoke logs, summary.json if completed. Advisory counts can be nonzero while compatibility succeeds; do not mistake exit success for production security approval. Registry audit failure is not zero vulnerabilities. OS/base-image vulnerability scan, independent advisory cross-check (including bundled RSC code), SBOM review, package provenance verification, secret scanning and separate production authentication acceptance are still mandatory. Review upcoming reported Dec 15 Next security release before final candidate approval; check official vendor notice and npm again then. The readiness gate remains pending, productionAuthorized=false.

Official references:
- https://nextjs.org/support-policy
- https://nextjs.org/docs/app/guides/upgrading/version-16
- https://registry.npmjs.org/next/latest
- https://registry.npmjs.org/react/latest

Static verification: all six embedded Python blocks compiled in disposable runtime; scope checks passed. Bash was not available in that runtime, so run bash -n locally before executing. No dependency installation, npm audit, candidate build or runtime smoke has yet been performed.
