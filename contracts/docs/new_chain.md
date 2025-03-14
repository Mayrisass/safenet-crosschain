# Adding new chain into Safenet

This document specifies the process to add a new chain to the Safenet ecosystem.

These are the contracts which need to be deployed in the new action chain:
- Message Sender
- Message Receiver (including redeployed Message Senders)
- EntryPoint
- Guard
- Settlement Engine

These are the contracts which needs to be redeployed in all the other action chains:
- Message Sender with updated chain ids & selectors
- Message Receiver with updated message senders (including the message sender in the new action chain), chain ids & selectors

Note: Follow [updating contracts](./updating_contracts.md) documentation to know how to update a contract.

These are the contracts which needs to be updated based on the address from the new action chain:
- Attestation Handler
    - Adding the new EntryPoint
    - Adding the new settlement channel (Settlement Engine & Message Receiver)
- Protocol Guarantees
    - Adding the token equivalent in new chain to `crossChainTokenAddresses`
