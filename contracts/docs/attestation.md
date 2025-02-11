# Attestation

An *attestation* is a record of the execution of a Safenet *action* on an *execution chain*. It includes details about the underlying Safe transaction (`SafeTx`) with additional Safenet-action-specific metadata (such as information about the pre-fund from the liquidity provider and debit and fee amounts needed for settlement). Note that an attestation is **unique** for a given executed Safenet action and Safe transaction (the nature of the non-replayability of Safe transactions guarantees the uniqueness).

There are two possible kinds of attestations:

- **Invalid:** An invalid attestation does not correspond to a valid Safenet action and thus cannot be used for a settlement. They can be invalid for any number of reasons, some examples include:
    - There is no record of a Safe transaction executed for that particular action
    - One or more guarantees were not upheld, or are not verifiable, for the particular attestation
- **Valid:** A valid attestation corresponds to an executed Safenet action where all Safenet guarantees were provably upheld. A valid attestation can be used for settlement. Any attempt to challenge such a settlement or attestation by a malicious validator will result in losing the collateral for the validator, and the settlement will go through in the end.

Attestation timestamps must be recorded to sequence events across chains.
- **ASSUMPTION:** All supported chains have a “reasonable” (i.e., do not deviate from the actual time) notion of `block.timestamp`, which are **monotonically increasing**.
- Information availability is recorded with its timestamp, which allows the challenge process to prove that information was missing when the challenge started.

## Attestation Hash

From an attestation, a **globally unique** hash can be computed. This hash must be unique - no two different Safenet actions should be able to produce the same attestation hash. This hash is used as an identifier throughout the settlement process.

Currently, we use the EIP-712 struct-hash. This has the following nice properties:

- The hash can be signed over with existing wallet implementations and is standardized.
- EIP-712 is injective and pure over its input, making it suitable for a globally unique hash.
- Is a well-defined standard for hashing structured data (such as an attestation).
- `AttestationV1` will be hash-inclusion-proof, thanks to EIP-712.

The EIP-712 domain uses the `chainId` of the home chain and `verifyingContract` of the Guarantee engine!
- This ensures that attestation hashes stay **globally unique** even when migrating the home chain and guarantee engine address.
- Can be pre-baked for minor gas efficiency.

## Attestation Header & Handle

An attestation header has the concise information required to prove a guarantee. It includes details required for EIP 712 (`domainSeparator`), the details of the Safenet action, and the roots of `Spend`, `Debit`, and `Record` (instead of the whole struct array). This can be convenient when proving a guarantee without having all the required data.

An attestation handle, on the other hand, contains only the attestation hash, the safe in-home chain, and the attestation timestamp. It is also used for both proving (`prove(...)` in protocol guarantee) and checking if a guarantee is proven.

## Spend & Debit

These two are the main sources of information for spending and debiting details. The spend structure contains details of the token and the amount that needs to be spent (provided by the LP) in the chain where the Safenet action is being executed. The debit structure contains details of where the funds that were earlier spent could be recouped from the safe involved. For a single Safenet action, there could be multiple debits in different chains.

## Fees

`Fee`s are included as part of the `Debit`. Note that **fees are computed on the home chain and verified with a guarantee that the amount is correct.** This is a requirement so that fee parameterization **only** happens on the home chain and not on each side chain. For the MVP, fees are configured per `(chain * token)` pair with two parameters, `flat` and `ratio` such that the fees are:
- This implies that the processor sets the beneficiary - this is OK since they are collecting fees for their service.
- We can potentially change the guarantee logic to compare **total** fee amounts. This allows the processor to collect fees on whatever chain they see fit.
- This allows the fee mechanism to be upgraded over time, which is desirable.
- Regarding fee distribution, the processor and the Safe DAO will coordinate outside the Safenet guarantee engine on the payout.

## Record

`Record`s allow additional on-chain data specific to guarantees to be recorded at the time of execution to be included in the attestation. The advantage of this mechanism is that an `AttestationV1` contains all of the data necessary for verification for all our initial guarantees.
