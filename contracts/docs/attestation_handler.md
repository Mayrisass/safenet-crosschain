# Attestation Handler

The `SafenetAttestationHandler` contract is designed to handle attestations within the Safenet ecosystem. This contract allows anyone to bridge attestations. The attestation handler also receives the attestation receipt from trusted entrypoints through message receivers. Thus, the attestation handler also serves as the main point of contact between the entrypoint where the execution of the Safenet action occurs and the settlement engine where the funds used in the Safenet action are settled.

An owner, likely Safe DAO, controls the attestation handler and is responsible for updating key actors in the Safenet setup:
- Protocol Guarantees
- User Guarantee Handler
- Entrypoints (for all supported chains)
- Settlement config (contains message receiver & settlement engine for all supported chains)
- Message Sender & Receiver (for home chain)

## Key Responsibilities

- **Receive Attestation**: Contract can receive new attestations from entrypoints in different chains through message receiver contracts indicating the proper execution of a particular safenet action.
- **Bridge Attestation**: Once an attestation is proven (both Protocol Guarantees and User Guarantees), the attestation receipt can be bridged to all the required settlement chains where the settlement engine settles the debit from the Safenet-related Safe account to the liquidity provider.
