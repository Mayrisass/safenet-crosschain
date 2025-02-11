# Settlement

The *process* by which a processor recovers funds from a Safe belonging to the Safenet account, which had executed an action. As part of the Safenet action, a short-term loan was issued by a liquidity provider and guaranteed by the processor. The settlement allows the processor to debit funds from another Safe and another chain belonging to the same cross-chain Safenet account to repay the loan to the liquidity provider. **Note that one Safenet action can have multiple settlements**.

## Settlement Data Structure

- The `Settlement` state structure contains all the required information for execution and validation.
    - settlement and challenge deadlines (i.e. `initTimestamp + settlementPeriod` and `initTimestamp + challengePeriod` respectively)
    - its current status (including whether or not it has been executed to prevent multiple executions of the same valid settlement).
    - The initiator and challenger.
- The settlement hash can uniquely identify a settlement.
- Every settlement can be deterministically computed on the home chain for a given debit index. This allows to push `bridgeAttestationReceipt()` signals for ALL settlements once an attestation is proven to be valid 
- Settlements must be timestamp-aware.
