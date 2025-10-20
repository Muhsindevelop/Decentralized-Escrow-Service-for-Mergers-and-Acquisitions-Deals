DECENTRALIZED ESCROW SERVICE FOR M&A DEALS
=========================================

Project: Decentralized Escrow Service for Mergers and Acquisitions Deals (DealsEscrow)

This repository contains Clarity smart contracts, tests, and tooling for a non-custodial escrow service designed to facilitate M&A transactions on the Stacks blockchain. The system separates the asset-holding escrow logic from condition management and metadata storage, enabling auditable, automated releases of escrowed assets when predefined closing conditions are met.

Repository contents
-------------------

- `contracts/` — Clarity smart contracts (core escrow, condition manager, metadata store and related modules).
- `tests/` — Unit and integration tests powered by Vitest and Clarinet test helpers.
- `docs/` — Design documents and a detailed requirements specification (found in `docs/Decentralized-Escrow-Service-for-Mergers-and-Acqu....md`).
- `Clarinet.toml` — Clarinet configuration for contract analysis and testing.
- `package.json` — Node scripts and dev dependencies used for testing. Key scripts:
  - `npm test` — run the test suite using Vitest.
  - `npm run test:report` — run tests with coverage and costs reporting.
  - `npm run test:watch` — watch tests and contracts for changes (requires chokidar-cli).
- `settings/` — Network configuration files for different Stacks environments (Devnet, Testnet, Mainnet).

Prerequisites
-------------

1. Node.js (16+ recommended) and npm installed.
2. Clarinet (command-line tool for building and testing Clarity contracts). Install per Clarinet docs.
3. (Optional) A Stacks node or access to a public network for integration or deployment steps.

Install dependencies
--------------------

Run the following in the repository root to install Node dependencies:

```pwsh
npm install
```

Basic usage
-----------

1. Static checks and contract analysis (using Clarinet):

```pwsh
clarinet check
```

1. Run the test suite locally (unit tests with Clarinet helpers and Vitest):

```pwsh
npm test
```

1. Run tests with coverage and cost reporting:

```pwsh
npm run test:report
```

Project layout and core concepts
--------------------------------

- Escrow core contract: responsible for receiving and holding assets (STX or SIP-010 fungible tokens) and performing atomic transfers when release conditions are met.
- Condition manager contract: records and manages the lifecycle of precedent conditions (who may mark them as met, and how the aggregate deal status is determined).
- Deal metadata store: stores references to off-chain documents (Gaia URIs) and anchors cryptographic hashes on-chain for integrity and non-repudiation.

Documentation
-------------

The `docs/Decentralized-Escrow-Service-for-Mergers-and-Acqu....md` file contains a complete specification, technical stack notes, contract data structures, workflow, security considerations, and future enhancements. Read it to understand design decisions and contract interactions.

Testing and development workflow
--------------------------------

- Use `Clarinet.toml` for static analysis options. It includes a check-checker configuration that can be adjusted to tune static safety checks.
- Tests are located in `tests/` and use `vitest` with the `vitest-environment-clarinet` helpers and the `@hirosystems/clarinet-sdk` where necessary.

Recommended commands during development:

```pwsh
# Install dependencies
npm install

# Run contract checks
clarinet check

# Run tests
npm test

# Run tests on file change (watch)
npm run test:watch
```

Contribution guidelines
-----------------------

- Open an issue to propose changes or report bugs.
- Create feature branches and open pull requests with clear descriptions and small, focused changes.
- Include or update tests for any functional change to the contracts or test helpers.
- Keep Clarity contract changes minimal and well-documented; preference is given to modular, upgradeable designs (separate condition management from funds-holding logic).

License and authors
-------------------

See repository metadata for licensing. If a license file is not present and you'd like to publish this project, add a LICENSE file (MIT or similar) and update `package.json` with author and license fields.

Notes and next steps
--------------------

- If you plan to deploy to public networks, perform a security audit and consider an upgradeable pattern or governance for arbitration.
- Optionally add a short `CONTRIBUTING.md` and `CODE_OF_CONDUCT.md` for community contributions.
