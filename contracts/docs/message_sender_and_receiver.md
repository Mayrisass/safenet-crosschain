# Message Sender & Receiver

Message sender & receiver contracts are crucial in bridging the required details between the necessary parties. The main flow of data happens in two conditions:
- Attestation Hash: The attestation hash is bridged from the entrypoint in the execution chain to the attestation handler in the home chain. This ensures that a particular Safenet action occured in the execution chain.
- Settlement Hash: Settlement hash is bridged from the attestation handler in the home chain to the settlement engine in the settlement chain. This ensures that a particular settlement is valid and can be executed in the settlement chain.

The message sender and receiver contract follows a particular interface mentioned in `IMessageSender` and `IMessageReceiver`. This allows us to be message bridge agnostic and use any available bridging mechanism that is secure enough for this use case.

The message sender should be able to send messages not only cross-chain but also in the same chain as it is deployed (Consider a case where the execution chain and home chain are the same, and the attestation hash has to be provided to the attestation handler). The message sender should append the original `msg.sender` address to the data part when sending the message so that the message receiver can verify that the message is coming from a genuine sender.

The message receiver should verify the caller of the message and check the message sender information available in the data part of the message. Message receivers could receive messages directly from the message sender (if on the same chain) or from a bridge (if on a different chain). In the latter case, we should check two things:
- that the message was sent from a trusted message sender contract in the message originating chain.
- the data part of the message should also contain the actual sender (either an entrypoint or an attestation handler).
These checks are very important, as anyone can use a general-purpose message bridge to send a message to the receiver.

## CCIP

For the MVP, we are using Chainlink CCIP as our bridging mechanism. CCIP allows sending and receiving messages from all our supported chains in the MVP and provides a secure mechanism for doing so.

For sending a message, we use the `ccipSend(...)` through the CCIP router. For receiving, we inherit the CCIP receiver contract and have implemented the `_ccipReceive(...)`, which allows receiving messages only from the CCIP router.
