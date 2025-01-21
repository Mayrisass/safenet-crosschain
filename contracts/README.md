## Safenet Contracts

The Safenet contracts utilize Smart Account capabilities to separate execution and settlement. Execution is the stage at which the user action is performed (i.e. a swap is performed onchain), while settlement is when the change to the account triggered by the action is finalized. This allows to debit the user's funds only after the interaction is successfully executed. This functionality is limited to Safe accounts and requires fronting the funds used by the user interaction.

### Execution and Settlement

The Execution is represented by an [Attestation](./src/libraries/Attestation.sol) (TODO: maybe rename it to ExecutionAttestation), which is created when interacting with the [Entrypoint](./src/SafenetEntryPoint.sol). The Attestation is linked to different [Settlements](./src/libraries/Settlement.sol), which can be finalized on the corresponding accounts.

![Separation of Execution and Settlement](./docs/separation_execution_settlement.jpg)


The default path to handle a Safenet action is to take a signed Safe transaction and call the [Entrypoint](./src/SafenetEntryPoint.sol#L73). The Entrypoint will emit the [Attestation information](./src/SafenetEntryPoint.sol#L107) on successful execution of the Safe transaction. These are used to call the [Settlement Engine](./src/SafenetSettlementEngine.sol) to settle/finalize the Safenet action and debit the user account. It is important that the link between Attestation and Settlement is verified. To incentivize the correctness of this, a collateral has to be provided when triggering the Settlement. 

![Execution and Settlement flow](./docs/execution_settlement_flow.jpg)

### Verification of Settlement

The settlement can be initiated during the init period. This period is set in the [Settlement Engine](./src/SafenetSettlementEngine.sol).

Verifying the link between Attestation and Settlement is not always directly possible onchain. Therefore, the Settlement will only be executed after a challenge period. During this period, it is possible to challenge the Settlement on the [Settlement Engine](./src/SafenetSettlementEngine.sol). It is required to provide collateral when challenging a Settlement to avoid a denial of service attack. 

When the Settlement has been challenged, the proof period starts. Now it is necessary for the Processor to prove the link between the Attestation and the Settlement. For this it is possible to request the Entrypoint to send the information to the Settlement Engine contract. As multiple Settlements (on different networks) can be linked to a single Attestation, this process is proxied through an [Attestation Handler](./src/SafenetAttestationHandler.sol). The Attestation Handler will verify the information from the Entrypoint and signal the different Settlement Engines that the Settlement is valid. These and some additional requirements are handled in the [Protocol Guarantees](./src/SafenetProtocolGuarantees.sol).

When the settlement is ready to be finalized, which means that it is either:
1. Initialized without a challenge
2. Challenged and proven
3. Challenged and not proven

A finalizing action can be triggered by the processor or the challenger. Finalizing action for the challenger is invalidating the settlement and getting back the collateral. Finalizing action for the processor is executing the settlement and debiting the user account.

![Verification flow](./docs/verification_flow.jpg)

In case the link between the Attestation and the Settlement cannot be proven in the given timeframe, the Settlement will be marked as invalid and cannot be finalized.

// TODO detailed information on protocol guarantees in separate page

### Additional Guarantees

Additional guarantees can be configured for a Safenet Action, which are managed through the [User Guarantees Handler](./src/SafenetUserGuaranteesHandler.sol) that resides on the `Home Chain`. When a settlement is verified, the Attestation Handler interacts with the User Guarantees Handler to ensure that the configured additional guarantees have been proven.

![Guarantee flow](./docs/guarantee_flow.jpg)

// TODO detailed information on implemented guarantees in separate page

### Challenge flow across networks

As execution and settlement can occur on different chains, a "star" architecture was chosen to optimize the flow of information. At the center of this architecture is the Attestation Handler, which resides on the `Home Chain`. The Entrypoint sends data from the `Execution Chain` to the Attestation Handler via a message bridge (e.g. ChainLink). Once the Attestation Handler processes the information, it signals the Settlement Engines on the various `Settlement Chains` through another message bridge, ensuring secure and efficient communication across the system.

![Multichain setup](./docs/multichain_setup.jpg)

### Ensure Account State

The delay between execution and settlement introduces the risk that the account state may change, potentially making the settlement execution impossible. To ensure predictable settlement execution, it is crucial to maintain the integrity of the account state. The [Guard](./src/SafenetGuard.sol) is used to prevent any actions that could invalidate pending settlements. This process is monitored by a [Guarantor](./src/SafenetGuard.sol#L24). Additionally, the Guard can be disabled after a specified [delay](./src/SafenetGuard.sol#L19), allowing for the finalization of pending settlements.


### Deployment Considerations

To deploy Safes that are immediately Safenet-enabled, it is necessary to provide an [SafenetAccountInit](./src/libraries/SafenetAccountInit.sol) contract. To ensure the same address for the Safes across multiple networks, the SafenetAccountInit contract must be deployed at the same address on each network. The SafenetAccountInit contract is responsible for setting the Guard and adding the Settlement Engine as a module on the Safe account. Since the addresses of the Settlement Engine cannot be guaranteed to remain the same across networks (due to dependencies on bridges), different configurations for supported chains are [hardcoded inside the contract](./src/libraries/SafenetAccountInit.sol#TODO).