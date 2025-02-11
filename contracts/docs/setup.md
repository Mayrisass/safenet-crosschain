# Safenet Setup

The Safenet MVP requires the same safe address across chains for the settlement process proof. We need the same deployment parameters in the Safe initializer because the Safe address depends on those parameters. In the [SafeProxyFactory](https://github.com/safe-global/safe-smart-account/blob/v1.4.1-3/contracts/proxies/SafeProxyFactory.sol), the initializer data is used within the `salt`, which is used in the proxy creation using `CREATE2`.

The [SafenetSetup](../src/libraries/SafenetSetup.sol) contract provides the required Safe module & guard addresses depending on the execution's environment chain ID. These addresses are hardcoded values based on the chain in which they are deployed.

This has to be used with `SafeToL2Setup` with a `Multisend` for deployment to consider required changes to the `masterCopy` if the chain is an L2.
