**:warning: Disclaimer: This repository contains unaudited and potentially unsafe code; use at your own risk! :warning:**

# Code Name: Safenet

This repository contains code for the Safenet (code name) project.

## Contracts

### Setup

- [Install Foundry](https://book.getfoundry.sh/getting-started/installation)
- Run `forge install`
- Run `forge build`

### Deploy

1. Specify the environment variables in `.env`
2. Run `source .env`
3. Run `forge script script/Deploy.s.sol:DeployScript --rpc-url $FORGE_RPC --broadcast`
4. For some reason, the `--verify` flag doesn't work with the `SafeSingletonDeployer` contract. So, we need to verify the contract manually with the abi-encoded constructor params:

Grab the address and constructor params from the deployer script output:

```
== Logs ==
  ABI-Encoded constructor params for verification:

  0x0000000000000000000000001c3733ded7012f6528131c45ef0b3a9b60315ab90000000000000000000000000000000000000000000000000000000000093a80
```

5. Run `forge verify-contract <address> --rpc-url $FORGE_RPC --constructor-args <constructor-args>`. If necessary, specify the etherscan api key with `--etherscan-api-key <key>` and the url with `--verifier-url <url>`.

### Testing

- Run `forge test`

### Documentation

- [Guard](./docs/Guard.md)
