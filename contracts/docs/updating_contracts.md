# Updating Contracts

This document provides information on how to update a contract in the Safenet ecosystem along with the considerations and the dependencies when doing so.

NOTE: Please read [time periods](./time_periods.md) documentation to know about the considerations to keep in mind for the pending attestations and processes.

## Attestation Handler

- Updating the Attestation Handler will require creating new instances of the below contracts:
    - EntryPoint (in all action chains)
    - Settlement Engine (in all action chains)

## Protocol Guarantees

- Updating the Protocol Guarantees will require updating the below contracts:
    - Attestation Handler
        - `scheduleProtocolGuaranteesUpdate(...)`
        - Once `SafenetAttestationHandler.DELAY` is passed, `finalizeProtocolGuaranteesUpdate(...)`

## User Guarantees Handler

- Updating the User Guarantees Handler will require updating the below contracts:
    - Attestation Handler
        - `scheduleUserGuaranteesHandlerUpdate(...)`
        - Once `SafenetAttestationHandler.DELAY` is passed, `finalizeUserGuaranteesHandlerUpdate(...)`

## EntryPoints

- Updating the EntryPoint (in any action chain) will require updating the below contracts:
    - Attestation Handler (in home chain)
        - `scheduleEntryPointUpdate(...)`
        - Once `SafenetAttestationHandler.DELAY` is passed, `finalizeEntryPointUpdate(...)`
    - Guard (in that action chain)
        - `setEntryPoint(...)`

## Guard

- Updating the Guard will require updating the below contracts:
    - Safe (in that chain)
        - Removing the previous Guard from all Safe (`Safe.setGuard(...)`)
        - Adding the new Guard in all Safe (`Safe.setGuard(...)`)

## Settlement Engine

- Updating the Settlement Engine will require updating the below contracts:
    - Safe (in that chain)
        - Removing the previous Settlement Engine module from all Safe
        - Adding the new Settlement Engine module in all Safe
    - Attestation Handler (in home chain)
        - `scheduleAddingSettlementChannelUpdate(...)`
        - Once `SafenetAttestationHandler.DELAY` is passed, `finalizeSettlementChannelUpdate(...)`

## Message Senders

- Updating the Message Sender will require creating new instance of the below contracts:
    - Message Receiver (in that chain)
    - EntryPoint (in that chain)
- Updating the Message Sender will require updating the below contracts:
    - Attestation Handler (in home chain)
        - `scheduleMessageSenderUpdate(...)`
        - Once `SafenetAttestationHandler.DELAY` is passed, `finalizeMessageSenderUpdate(...)`

## Message Receivers

- Updating the Message Receiver will require creating new instance of the below contracts:
    - Settlement Engine (in that chain)
- Updating the Message Sender will require updating the below contracts:
    - Attestation Handler (in home chain)
        - `scheduleMessageReceiverUpdate(...)`
        - Once `SafenetAttestationHandler.DELAY` is passed, `finalizeMessageReceiverUpdate(...)`
