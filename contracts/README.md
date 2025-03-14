## Safenet Contracts

The Safenet contracts utilize Smart Account capabilities to separate execution and settlement. Execution is the stage at which the user action is performed (i.e. a swap is performed onchain) and happens on the `Execution Chain`. Settlement is when the change to the account triggered by the action is finalized and happens on the `Settlement Chain`. This allows to debit the user's funds only after the interaction is successfully executed. This functionality is limited to Safe accounts and requires fronting the funds used by the user interaction.

### Execution and Settlement

The Execution is represented by an [Attestation](./docs/attestation.md), which is created when interacting with the [Entrypoint](./docs/entrypoint.md). The Attestation is linked to different [Settlements](./docs/settlement.md), which can be finalized on the corresponding accounts.

![Separation of Execution and Settlement](./docs/separation_execution_settlement.jpg)

The default path to handle a Safenet action is to take a signed Safe transaction and call the Entrypoint (`executeSafenetAction(...)`) . The Entrypoint will emit the Attestation information (`SafenetAttestation(...)` event) on successful execution of the Safe transaction. These are used to call the [Settlement Engine](./docs/settlement_engine.md) to settle/finalize the Safenet action and debit the user account. It is important that the link between Attestation and Settlement is verified. To incentivize the correctness of this, a collateral has to be provided when triggering the Settlement.

![Execution and Settlement flow](./docs/execution_settlement_flow.jpg)

### Verification of Settlement

The settlement can be initiated during the init period. This is specified to avoid having a processor holding onto a user's funds for indefinite period. This period is set in the [Settlement Engine](./docs/settlement_engine.md).

Verifying the link between Attestation and Settlement is not always directly possible onchain. Therefore, the Settlement will only be executed after a challenge period. During this period, it is possible to challenge the Settlement on the [Settlement Engine](./docs/settlement_engine.md). It is required to provide collateral when challenging a Settlement to avoid a denial of service attack.

When the Settlement has been challenged, the proof period starts. Now it is necessary for the Processor to prove the link between the Attestation and the Settlement. For this it is possible to request the Entrypoint to send the information to the Settlement Engine contract. As multiple Settlements (on different networks) can be linked to a single Attestation, this process is proxied through an [Attestation Handler](./docs/attestation_handler.md). The Attestation Handler will verify the information from the Entrypoint and signal the different Settlement Engines that the Settlement is valid. These and some additional requirements are handled in the [Protocol Guarantees](./docs/protocol_guarantees.md).

When the settlement is ready to be finalized, which means that it is either:

1. **Initialized & executed without a challenge:** The settlement can be executed by the processor to debit the user.
2. **Challenged and proven>** The settlement can be executed by the processor to debit the user.
3. **Challenged and not proven:** the settlement can be invalidated by the challenger to get back the collateral (of both challenger & initiator).

![Verification flow](./docs/verification_flow.jpg)

In case the link between the Attestation and the Settlement cannot be proven in the given timeframe, the Settlement will be marked as invalid and cannot be finalized.

#### Protocol Guarantees

Protocol Guarantees are guarantees which needs to be proven by all Safenet action attestations. These are the guarantees defined by Safenet, and is mandatory to be guaranteed by all attestations. Unlike user guarantees, these doesn't need to be installed by the user, and neither can be uninstalled. These guarantees will check the basic things like fees, safe address connections (among execution and settlement chains), spend amount, etc.

### Additional Guarantees

Additional guarantees can be configured for a Safenet Action, which are managed through the [User Guarantees Handler](./docs/user_guarantees_handler.md) that resides on the `Home Chain`. When a settlement is verified, the Attestation Handler interacts with the User Guarantees Handler to ensure that the configured additional guarantees have been proven.

![Guarantee flow](./docs/guarantee_flow.jpg)

// TODO detailed information on implemented guarantees in separate page

### Challenge flow across networks

As execution and settlement can occur on different chains, a "star" architecture was chosen to optimize the flow of information. At the center of this architecture is the Attestation Handler, which resides on the `Home Chain`. The Entrypoint sends data from the `Execution Chain` to the Attestation Handler via a message bridge (e.g. ChainLink CCIP). Once the Attestation Handler processes the information, it signals the Settlement Engines on the various `Settlement Chains` through another message bridge, ensuring secure and efficient communication across the system.

![Multichain setup](./docs/multichain_setup.jpg)

### Message Sender(s) & Receiver(s)

To communicate the attestation hash and settlement hash across chain (i.e. between Execution Chain, Home Chain & Settlement Chain), we use [MessageSenderAndReceiver](./docs/message_sender_and_receiver.md) contracts. These are created in such a way that it is agnostic on the protocol we use to do cross chain messaging.

### Ensure Account State

The delay between execution and settlement introduces the risk that the account state may change, potentially making the settlement execution impossible. To ensure predictable settlement execution, it is crucial to maintain the integrity of the account state. The [Guard](./docs/guard.md) is used to prevent any actions that could invalidate pending settlements. This process is monitored by a Guarantor. Additionally, the Guard can be disabled after a specified delay, allowing for the finalization of pending settlements.

### Deployment Considerations

To deploy Safes that are immediately Safenet-enabled, it is necessary to provide a [SafenetSetup](./docs/setup.md) contract. To ensure the same address for the Safes across multiple networks, the SafenetSetup contract must be deployed at the same address on each network. The SafenetSetup contract is responsible for setting the Guard and adding the Settlement Engine as a module on the Safe account. Since the addresses of the Settlement Engine cannot be guaranteed to remain the same across networks (due to dependencies on bridges), different configurations for supported chains are hardcoded inside the contract (`getSafenetContracts(...)`).

### Deployment instructions

The Safenet contract suite requires a multi-step deployment process because of the dependencies between the contracts. Sometimes these dependencies span across multiple networks, so please follow the instructions carefully.

Before the deployment you should know which networks you're deploying to, it's a little bit cumbersome to add new networks because of the configurations stored in the contracts.

Note: Once the deployment is complete, we also need to initialize the [Attestation Handler](#post-deployment-initialization-instructions)

#### Prerequisites

- Configure the deployer mnemonic or private key in the `.env` file.
- Configure required variables in the `.env` file.
- Configure the networks you're deploying to in the `hardhat.config.ts` file and make sure to specify correct tags for the networks:

```
networks: {
  <network>: {
    tags: ['action-chain']
  },
  <network>: {
    tags: ['home-chain', 'action-chain']
  }
}
```

##### Option 1: Manual deployment (Recommended)

It is recommended to deploy the contracts step by step to get a better overview of the contract hierarchy and dependencies.

1. Deploy the CCIP Sender Contracts

Run:

```
npm run deploy:ccip-senders
```

This will deploy the CCIP Sender contracts for all the networks specified in the `hardhat.config.ts` file.

2. Deploy the CCIP Receiver Contract

Run:

```
npm run deploy:ccip-receivers
```

This will deploy the CCIP Receiver contract for all the networks specified in the `hardhat.config.ts` file. The CCIP Receiver contract depends on the CCIP Sender contracts. During the deployment, the Sender Contract addresses are fetched from the deployments directory, so make sure to keep the deployments directory.

3. Deploy Safenet contracts

Configure the required parameters for the contracts in the `.env` file and run

```
npm run deploy:safenet-contracts
```

4. Deploy Safenet Setup contract

Fill in the addresses of the contracts deployed in the previous steps to the `SafenetSetup` contract and run:

```
npm run deploy:safenet-setup
```

5. Verify the deployment

Use etherscan or automated tests [TODO] to verify the deployment and configuration.

##### Option 2: Automated deployment

Run:

```
npm run deploy:all
```

This will deploy all the contracts for all the networks specified in the `hardhat.config.ts` file.

It will not deploy the `SafenetSetup` contract because it needs to be manually edited with the correct addresses.

#### Testing Deployment Scripts Locally

Currently, this is a hacky way to test deployment, hopefully this will be improved in upcoming iterations.

##### Prerequisite

- [anvil](https://book.getfoundry.sh/anvil/)

##### Steps

1. We need atleast two networks to check things out. We can create two local networks using the below command:

Terminal 1:

```
anvil --port 8545 --chain-id 11155111 --mnemonic 'candy maple cake sugar pudding cream honey rich smooth crumble sweet treat'
```

Terminal 2:

```
anvil --port 8546 --chain-id 84532 --mnemonic 'candy maple cake sugar pudding cream honey rich smooth crumble sweet treat'
```

Note: If during transaction mining, it errors out due to `Max Fee Per Gas Less Than Block Base Fee`, then add `--base-fee 1` to both the above commands.

2. In the hardhat config file, comment out all other networks and add the below networks:

```
customA: {
  ...sharedNetworkConfig,
  url: `http://localhost:8545`,
  tags: ['home-chain', 'action-chain']
},
customB: {
  ...sharedNetworkConfig,
  url: `http://localhost:8546`,
  tags: ['action-chain']
}
```

3. Run the below command to deploy all contracts:

```
npm run deploy:all
```

Note: There might be some etherscan/sourcify verification based errors, which can be ignored safely for this check.

##### Logging deployment block numbers

Sometimes it is useful to know the block number at which a contract was deployed (for example, for indexing purposes). This can be done by running the following command:

Run:

```
npm run log-deployment-block-numbers
```

This will only work if the deployment artifacts contain the receipt with the block number. This is not the case for deployments done by other people, because the receipt is only available on the machine that did the deployment.

### Post-deployment Initialization instructions

The attestation handler needs to be initialized after deployment to set the `entryPoints` and the `settlementChannel` (this is due to circular dependency issue).

To initialize the Attestation Handler, run the below command:

```
npm run initialize:attestation-handler {home-chain-name}
```

where `home-chain-name` is the one with the tag: `home-chain` in hardhat networks.

### Running E2E tests

To run the e2e tests, configure the environment variables with "SAFENET_E2E\_" prefix in the `.env` file.

Look up the command for individual end-to-end tests in the `package.json` file.

Once configured, you can run the tests with (sample command):

#### Happy Path (without challenge)

```
npm run test:e2e:proven
```

#### Sad Path (with challenge)

```
npm run test:e2e:challenged
```

The tests will deploy the contracts and execute a sequence of transactions to test the Safenet protocol. It will use production cross-chain message bridges to send messages between chains.

Some tests may be long-running and require multiple runs to complete. Also, the tests might be time-bound: for example, in the test that tests proving and executing a settlement, the settlement execution period by default is configured to 3 hours. The test will fail if the executing step is not completed in time. In such a case, remove the cache file and run the test again.

The test state is cached in the `cache/e2e-tests/` directory, so the tests can be resumed from the same state. Please inspect the corresponding test file to understand the test flow and the state transitions.

IMPORTANT: Hardhat doesn't allow passing CLI arguments to scripts that are run with `hardhat run`, so the tests need to be run with Node.js (we currently use `tsx`).
