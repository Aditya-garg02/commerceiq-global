# GitHub publication audit

## Destination

- Account verified through GitHub CLI as [Aditya-garg02](https://github.com/Aditya-garg02).
- Repository `commerceiq-global`, local default branch `main`. [GitHub destination](https://github.com/Aditya-garg02/commerceiq-global)
- The repository was created as an empty private destination. The first push and public visibility require the owner's approval.
- Proposed topics include `ecommerce-analytics`, `business-intelligence`, `data-lineage`, `forecasting`, `react`, `fastapi`, and `postgresql`.

## Source and data boundaries

- The release contains application source, query definitions, migrations, configuration examples, deterministic tests, manifests, documentation, and reviewed screenshots.
- Local source archives, generated datasets, PostgreSQL storage and backups, uploads, environments, logs and test artifacts are ignored. The credential example uses empty secret fields.
- Reviewed all three original checkpoint trees and the release candidate for oversized blobs, credential formats, and matches to configured local secrets. The checkpoint commits were retained with their original hashes. The latest pre-lineage checkpoint is the parent of the release work. The earlier checkpoints remain under local checkpoint refs.
- The largest file in the candidate and checkpoints is 838,390 bytes. This is below GitHub's 50 MiB warning threshold. [GitHub file size limits](https://docs.github.com/en/repositories/working-with-files/managing-large-files/about-large-files-on-github)
- Reviewed the 16 new captures and earlier screenshots for credentials, account emails and private uploads. The new images were rendered with a temporary isolated user and were optimized losslessly.
- Dataset downloads retain publisher terms. The repository contains only code, documentation, the bundled geographic asset, and aggregate imagery derived from supported views. [Attribution](ATTRIBUTION.md)

## Verification

- 46 backend tests against the installed snapshots and isolated fixtures. The CI configuration passed 37 backend tests with nine snapshot-dependent tests skipped.
- 5 frontend unit tests, TypeScript type checking, ESLint, Prettier, Ruff and the production build.
- 43 full-snapshot browser workflows, plus two browser smoke workflows using a generated fixture. The full run skipped one duplicate mobile API ownership test.
- Docker Compose configuration, local API health, the approved Global Intelligence Command Center source comparison, and local documentation and image links.
- GitHub Actions is configured for a dataset-free check. The GitHub service will run it after the first push.

[Application screenshots](SCREENSHOTS.md) · [Local and CI test commands](../CONTRIBUTING.md#verification)
