# Time Periods

Safenet architecture contains different time periods and delays for different contracts. The below are the considerations to keep in mind while setting these values:

- `DELAY` in `SafenetProtocolGuarantees`
    - Use: To delay the update on fees.
    - Immutable: Yes
    - Fee
        - To be set during Safenet Setup?
            - Yes: If we want to set fees for a particular chain and token.
            - No: If we don't want to charge fees at the start of launch.
    - Considerations:
        - After the new fee is set, the previous attestations will be invalid.
            - Solution: Proving all the remaining attestation right before the change is executed (estimated downtime to process new Safenet transaction is around 5-7 minutes, as only sending the attestation from entrypoint to attestation handler + proving the protocol guarantees is required)

- `DELAY` in `SafenetAttestationHandler`
    - Use: To delay the update of new:
        - Protocol Guarantees
        - User Guarantees Handler
        - Message Sender
        - Message Receiver
        - EntryPoints
        - Settlement Channel
    - To avoid cycling dependency, only two of the above requires setup outside of constructor:
        - EntryPoints
        - Settlement Channel
    - EntryPoints
        - To be set during Safenet Setup? Yes, without entrypoint, we won't be able to pass the attestation details from a valid entrypoint to the attestation handler.
    - Settlement Engine
        - To be set during Safenet Setup? Yes, without settlement channel, we won't be able to pass the settlement details for a valid attestation from the attestation handler to the correct settlement engine.
    - Considerations:
        - After a new entrypoint is set, the previous attestations will be invalid.
            - Solution: Sending all the remaining attestation pending to be settled right before the change is executed (estimated downtime to process new Safenet transaction is around 5-7 minutes, as only sending the attestation from entrypoint to attestation handler is required)
        - After a new settlement engine is set, the pending settlement initiations & challenges will be invalid.
            - Solution:
                - Initiating attestations which are not initiated yet.
                - Bridging the required attestation & settlement details.
                - Executing the settlement in all chains.
                - This will result in an estimated downtime of 5-7 minutes to process in Safenet transactions.

- `SettlementEngineParams`
    - There are four periods in these:
        - `initPeriod`: The period after the attestation timestamp when the settlement can be initiated.
        - `challengePeriod`: The period after initiation when the challenge can be initiated.
        - `proofPeriod`: The period after the challenge when the proof can be verified.
        - `executionPeriod`: The period after settlement or a successful challenge can be executed.

## Dependency

Based on delay (configurable only at deployment time, i.e. immutable), there are particular dependency with other parts of the contract related to timestamp.

- `DELAY` in `SafenetAttestationHandler`
    - Ideally, `SafenetAttestationHandler.DELAY` > SettlementEngineParams `initPeriod + challengePeriod + proofPeriod`
        - This is because the `SafenetAttestationHandler.DELAY` is the time period which can change cruicial parts of the Safenet setup, which can affect the proof process for an attestation.
    - Must: `SafenetAttestationHandler.DELAY` > Block time of execution chain (sending attestation hash to home chain) + 2 * CCIP message transfer (execution chain to home chain & home chain to settlement chain) + 2 * Block time of settlement chain (initialize settlement)
        - Note: 2 * Block time of settlement chain is used because the proof can only be provided after initialization (So, CCIP message has to come after initialization) 

# Downtime

In the above solution, we estimated often the downtime of few minutes, that is based on the assumption that these essential steps are required for completing the settlement:

- CCIP message from EntryPoint to Attestation Handler (~5 mins)
- Initiating Settlement (Possible multiple settlement chains): Initiation of settlement(s) in settlement chain for the attestation (~20 sec, assuming the highest block timestamp, as the settlement can happen on multiple chains, including ethereum)
- Batch tx (home chain): Prove protocol guarantees and bridge verification receipt (~20 sec)
- CCIP message from attestation handler (home chain) to settlementt chain(s) (~5 min)
- Execute tx in settlement chain(s) (~20 sec, assuming the highest block timestamp, as the settlement can happen on multiple chains, including ethereum)
