# Settlement Engine

This contract is designed to manage and settle transactions within the Safenet system. It provides a secure and efficient way to handle settlements between two parties, ensuring that all conditions are met before executing the settlement.

The settlement engine contract manages the lifecycle of [settlements](./Settlement.md) between parties. It allows for the initiation, challenge, execution, and invalidation of settlements based on predefined conditions and timeframes. The contract ensures that all necessary collateral is provided and the settlement process is transparent and fair.

## Settlement State:

Settlements can have multiple states:

- **Init:** The settlement process was started on the settlement chain. This is the initial state for a settlement. The settlement will stay in this state until the `challenge period` is over or a `verify()` signal is received from the home chain indicating the validity of the settlement was proven. The latter allows processors to fast-track settlements if needed (hedge risk for large loans, etc.). It can be executed if the settlement doesn't move away from the init state during the challenge period.
- **Challenged:** A validator issued a challenge indicating that the settlement belongs to an invalid attestation. This can only happen during the `challenge period` after the settlement has been started. The processor must trigger the `verify()` signal from the home chain to prove the settlement is valid. Otherwise, it can be moved to the **invalid** state.
- **Proven:** The settlement is verified by receiving the `verify()` signal from the home chain. At this point, the settlement can be executed, actually debiting (i.e. transferring) the funds from the Safe to the liquidity provider.
- **Executed**: The settlement has been successfully executed. It can only be moved here from INIT or PROVEN state. *This is a final state.*
- **Invalid:** The settlement is invalid, as it was challenged, but no `verify()` signal was received from the home chain, indicating that its validity was verified. Can only move here from a CHALLENGED state. *This is a final state.*

```mermaid
stateDiagram-v2
    [*] --> init: init()
    init --> executed: wait{challenge period}, execute()
    init --> proven: prove()
    init --> challenged: challenge()
    challenged --> proven: prove()
    challenged --> invalid: wait{challenge period}
    proven --> executed: execute()
    executed --> [*]
```

## Settlement Time Period

The settlement process must adhere to specific time periods regulated by the settlement engine:

1. **Initialization Period**: Time to initiate settlement after the attestation timestamp.
2. **Challenge Period**: Time to contest the settlement following the initialization period.
3. **Proof Period**: Time to establish the validity of the settlement after the challenge period.
4. **Execution Period**: Final action time for executing the settlement or concluding the challenge.

## Data Structures:

- `SettlementState`: Represents the state of a settlement, including the finalized timestamp, initiator, challenger, and current status.
- `SettlementEngineParams`: Contains the parameters for the settlement engine, such as collateral requirements and various time periods.
