# Safenet EntryPoint

The processor always calls the entrypoint contract when relaying Safenet actions on the execution chain instead of calling Safe directly. This ensures that some bookkeeping can be recorded on-chain for all Safenet actions.

Additionally, the entrypoint contract is responsible for cross-chain communication. If proof of attestation is needed, information about executed Safenet transactions can be sent to the home chain for the challenge resolution.

There is one entrypoint contract per chain. This contract does not need additional authentication to execute Safe transactions (as the owners sign the transaction). This contract does need additional authentication for bridging to the home chain, **but this is configured on the home chain and can be managed by the Safe DAO**. Finally, the entrypoint can be owned by the processor - and thus the Safe DAO enabling the receipt of bridged messages from an entrypoint on the home chain is a way to officially signal a processor is allowed.

## Key Requirements

Some of the requirements of EntryPoint are:
- Executes the Safenet action correctly
    - Should only be allowed by a trusted relayer.
    - Should take funds from the liquidity provider and provide it to the required Safe.
    - Record any PRE & POST data during Safenet action execution.
    - Records successful execution of a Safenet action, i.e. an attestation
- Bridges the attestation hash to the home chain. This is a kind of “proof of execution” that can be used on the home chain.
    - Note that only the attestation hash is bridged. The full data can be used on the home chain by `require(hash(attestation) == receivedAttestationHash)` for some passed-in `attestation` value.
    - The Safe DAO selectively trusts bridged messages from entrypoints on the home chain. **This is how it indicates that a processor belongs to Safenet.**
- Configuration changes need to be on a timer. Home chain “trusts” bridged messages from entrypoint instances, so having configuration that is not on a timer is problematic.
