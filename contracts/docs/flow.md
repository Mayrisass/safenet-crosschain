# Flow

## Overview

![Safenet](./safenet.jpg)

The above flowchart provides a complete picture of the Safenet architecture, including its participants, chains, and interaction flow.

### Participants

- [EntryPoint](./entrypoint.md)
- [Guard](./guard.md)
- [Attestation Handler](./attestation_handler.md)
- [Protocol Guarantees](./protocol_guarantees.md)
- [User Guarantees Handler](./user_guarantees_handler.md)
- [Message Sender & Receivers](./message_sender_and_receiver.md)
- [Settlement Engine](./settlement_engine.md)

### Chains

- Home Chain: where governance, security, and configuration of Safenet happens.
- Execution Chain: also called the destination/spend chain, where the actual execution, or spending by the safe, happens.
- Settlement Chain: also called the source/debit chain, where the actual settlement or debit from the safe happens.

## User Registration

```mermaid
sequenceDiagram
	actor U as User
	participant G as Guard
	participant A as Account
 
  U->>+A: execTransaction(self.setGuard())
  A->>G: supportsInterface()
  G-->>A: ok
  A->>A: sstore(GUARD_SLOT, Guard)
  deactivate A
```

## Deployment of Safenet Account

We can deploy and opt-in for a Safe account to make it a Safenet account. To achieve this, we do the following actions within one batch transaction on each supported chain without requiring a signature of the user:

- Deploy the Account of the user
    - During setup / initialization of the account we need to
        - set the `SafenetGuard` as a guard
        - enable the `SettlementEngine` as a module
        - migrate masterCopy to L2 (`SafeSetupToL2`)

The challenge is that the `SettlementEngine` and `SafenetGuard` likely have different addresses across different networks. Therefore, for the MVP, we use the [SafenetSetup](./setup.md) contract to get the addresses hardcoded for each supported chain.

Thus, the Safenet account deployment could be handled by the relayer with the following flow:

```mermaid
sequenceDiagram
	actor R as Relayer
	participant F as Factory
	participant A as Account
	participant Mul as Multisend
	participant S as SetupToL2
	participant O as SafenetSetup
 
  R->>+F: createProxyWithNonce()
  F->>+A: initialize()
  A->>+Mul: multisend(setupToL2, optIn)
  Mul->>+S: setupToL2
  S-->>-Mul: ok
  Mul->>+O: optIn()
  O->>A: setGuard(CHAIN_GUARD)
  O->>A: enableModule(CHAIN_MODULE)
  O-->>-Mul: ok
  Mul-->>-A: ok
  A-->>-F: ok

  deactivate F
```

The following are `delegateCalls`: multisend, setupToL2, optIn

## Execution

```mermaid
sequenceDiagram
	box MVP Processor
		actor P as Processor
		actor R as Relayer
		actor LP as Liquidity Provider
	end
	participant E as EntryPoint
  participant S as Settlement Engine
	participant G as Guard
	participant A as Account
	participant T as Target
 
  P->>R: cosignature
  R->>+E: executeSafenetAction()
  LP-->>A: transferFrom(Liquidity Provider, Account)
  E->>A: execTransaction()
  E->>G: checkSafeTransaction()
  G-->>R: ecrecover() or msgSender
  A->>T: CALL
  deactivate E
```

## Settlement

### Happy Flow

```mermaid
sequenceDiagram
	box MVP Processor
		actor P as Processor
		actor LP as Liquidity Provider
	end
	actor V as Validator
  participant S as Settlement Engine
	participant A as Account

  P->>S: init (WITH COLLATERAL Ξ)
  Note over S: Challenge Delay...
  V->>V: check settlement correctness
  Note over S: ...Challenge Delay
  P->>+S: execute
  S->>P: return COLLATERAL Ξ
  A-->>LP: transferFrom(Account, Liquidity Provider)
  deactivate S
```

### Sad Flow

```mermaid
sequenceDiagram
	box MVP Processor
		actor P as Processor
		actor LP as Liquidity Provider
	end
	actor V as Validator
	box rgb(255,165,0,0.2)
		participant AH as Attestation Handler<br>(HOME CHAIN)
	end
	participant MS as Message Sender
  participant S as Settlement Engine
	participant A as Account

  P->>S: init (With COLLATERAL Ξ)
	Note over S: Challenge Delay...
  V->>V: check settlement correctness
  
  opt Incorrect Settlement
	  V->>S: challenge (With COLLATERAL Ξ)
	end
  
  alt Correctness Proven
    AH-->>+MS: bridgeVerificationReceipt
	  MS->>S: processMessageFromReceiver
  P->>S: execute
    S->>P: return COLLATERAL Ξ
    A-->>LP: transferFrom(Account, Liquidity Provider)
    deactivate MS
  else
	  Note over S: ...Challenge Delay
	  P-->>P: punished: loses fronted funds
  end
```

### Correctness Proof

```mermaid
sequenceDiagram
	box MVP Processor
		actor P as Processor
	end
	box rgb(255,165,0,0.2)
		participant E as EntryPoint<br>(EXECUTION CHAIN)
		participant S as Settlement Engine<br>(SETTLEMENT CHAIN)
	end
	participant MSS as Message Sender<br>for Execution Chain
    participant MRH as Message Receiver<br>for Home Chain
	participant MRD as Message Receiver<br>for Settlement Chain
    participant MSH as Message Sender<br>for Home Chain
	participant AH as Attestation Handler
    participant PG as Protocol Guarantees
    participant UGH as User Guarantees Handler
	participant G1 as Guarantee 1...
	participant GN as ...Guarantee N
  
  P->>E: sendAttestation()
  E-->>MSS: sendMessage()
  MSS-->>MRH: receiveMessage()
  MRH->>AH: processMessageFromReceiver()

  P->>+PG: prove()
  P->>UGH: proveGuarantee()
  UGH->>G1: checkGuarantee()
  UGH->>GN: checkGuarantee()
  AH->>PG: isAttestationProvenNow()
  AH->>UGH: isAttestationProvenNow()
  P->>AH: bridgeVerificationReceipt()

  AH-->>MSH: sendMessage()
  MSH-->>MRD: receiveMessage()
  MRD-->>S: processMessageFromReceiver()
```
