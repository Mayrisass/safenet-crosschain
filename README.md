> [!WARNING]
> While this project has received an initial audit, there are known security issues that have not been resolved. Use at your own risk! See the [audits documentation](./doc/audits.md) for more information.

# Safenet

This repository contains code for the Safenet project.

## Contracts

### Setup

- [Install NodeJS](https://nodejs.org)
- Run `npm ci`

### Testing

- Run `npm run test -w contracts` | `npm test -w=@safe-global/safenet-contracts`

### Documentation

- [Overview](./contracts/README.md)
- [Governance](./contracts/docs/dao_governance.md)
- [Flow](./contracts/docs/flow.md)
- [Time Periods](./contracts/docs/time_periods.md)
- [Intra-Safenet Contract Updates and Dependencies](./contracts/docs/updating_contracts.md)
- [Adding new Action Chain](./contracts/docs/new_chain.md)
- [Assumption & Worst Case Scenarios](./contracts/docs/assumption.md)
