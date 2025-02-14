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
                - Challenging all initiated attestations.
                - Bridging the required attestation & settlement details.
                - Executing the settlement in all chains.
                - This will result in an estimated downtime of 5-7 minutes to process in Safenet transactions.

# Downtime

In the above solution, we estimated often the downtime of few minutes, that is based on the assumption that these essential steps are required for completing the settlement:

- CCIP message from EntryPoint to Attestation Handler (~5 mins)
- Batch tx (Possible multiple settlement chains): Initiation of settlement(s) in settlement chain for the attestation + challenge the settlement in settlement chain (~20 sec, assuming the highest block timestamp, as the settlement can happen on multiple chains, including ethereum)
- Batch tx (home chain): Prove protocol guarantees and bridge verification receipt (~20 sec)
- CCIP message from attestation handler (home chain) to settlementt chain(s) (~5 min)
- Execute tx in settlement chain(s) (~20 sec, assuming the highest block timestamp, as the settlement can happen on multiple chains, including ethereum)
