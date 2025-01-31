# DAO Governance

## Overview
Safenet governance is executed on the home chain, where governance oversees several smart contracts responsible for managing user and protocol guarantees. Additionally, it maintains control over contracts deployed on execution and settlement chains, albeit indirectly through the **Attestation Handler**, which ensures that these contracts are properly enabled within the challenge flow.

## Attestation Handler
The **Attestation Handler** plays a crucial role in managing governance updates. The DAO retains the authority to update both the **Protocol Guarantees** and the **User Guarantee Handler**, though these updates are subject to predefined delays to ensure stability and security.

## User Guarantees Handler
The **User Guarantees Handler** manages guarantees that users can install. The DAO can register guarantees, allowing users to install them as needed. Conversely, it can also unregister guarantees, preventing users from installing them in the future.

## Protocol Guarantees
Within the **Protocol Guarantees** contract, the DAO can set the fee for all Safenet actions. This ensures that governance maintains control over the economic aspects of the protocol.

## Settlement Engine
The **Settlement Engine** is designed to be immutable once deployed, with all parameters defined during construction. These parameters include various settlement conditions such as collateral, initialization period, challenge period, proof period, and execution period. Additionally, the constructor must specify the **Attestation Handler Address** on the home chain, the **CCIP Router Address**, and the **Home Chain Selector**.

To maintain consistency and security, the **Settlement Engine** should always be deployed using a **singleton factory**, ensuring its address is deterministically generated based on its constructor parameters. When the DAO needs to update the settlement parameters, it does so by unregistering the existing **Settlement Engine** and registering a newly deployed one with the desired parameters. This registration happens in the **Attestation Handler** deployed on the home chain to ensure proper governance and challenge flow integration.

## Entry Point
Like the **Settlement Engine**, the **Entry Point** contract is immutable once deployed, with its parameters fixed during construction. These parameters include the **Relayer Address**, the account responsible for relaying Safenet actions, the **Attestation Handler Address** on the home chain, and the **Message Sender Contract Address**, which is used for transmitting messages to the home chain.

The deployment process follows the same principles as the **Settlement Engine**, utilizing a **singleton factory** to ensure consistency in address generation. The DAO controls **Entry Point registration**, verifying the parameters by registering a specific **Entry Point** and **Message Sender** using their chain ID and addresses. If changes are needed, the DAO unregisters the previous **Entry Point** and its associated **Message Sender**, replacing them with new instances. This registration happens in the **Attestation Handler** deployed on the home chain to ensure proper operation within the governance framework.
