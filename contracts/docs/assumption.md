# Assumptions

As Safenet at this stage is an MVP, we have certain assumptions that we consider while using the system:

- Safe will operate as the sole processor.
- Only a limited number of chains will be supported initially.
- Only a single token (USDC) will be used to front funds in all supported chains.
- Safenet security features will only protect up to the transacted amount and not the user account.
    - **In particular, this implies that Safenet transactions require fronted funds.**
    - Additionally, Safenet security features will only be enabled for supported assets.
- The Safenet protocol will rely on optimistic validity proofs for the settlement flow. That is, settlements will be assumed to be correct until someone challenges it. When challenged, the processor must prove the validity of the settlement.
    Since all Safenet transactions involve settlements (as per the above point), every Safenet transaction will pass this optimistic validity proof scheme.
    - This does have the downside that not *all* forms of security checks can be implemented with strong guarantees for the user. For example, a "no delegetecall" guarantee is only protected up to the value of a Safenet transaction. This means that a 0-value transaction (like rotating an owner) doesn't have strong protection for the user - if the processor fails to check things, there is currently no economic punishment for them.
- We assume there is a mechanism for bridging information from all supported chains to a "home chain". This will be Ethereum Mainnet, as Safe DAO governance must be available on that chain to manage global Safenet configuration (such as adding and removing guarantees).
- Funds will only move outside user accounts after the settlement is complete and will not be transferred out of the user's account during the settlement period. Since a Safenet transaction requires funds to be fronted - these funds should already be guaranteed to be in the account by the processor
    - In particular, this is nice for the user - a bug in the processor would lead to funds lost by the processor/LP and not the user (as the settlement would fail).
- We expect external parties to run validators for the MVP's release (or at least shortly after). This helps us argue for strong user security guarantees.
    - This implies that challenges can be started without any special permission, and spam protection is baked into the challenge system through collateral deposit.
- All Safe transactions will be executed over an entrypoint contract (**not to be confused with the 4337 `EntryPoint` contract**). This makes it so Safe transactions are signed in the Safe{Wallet} interface as usual - there is no need to build special Safenet transactions. Additionally, this improves general Safe App compatibility.
    - An entrypoint is needed to store transaction execution receipt. This receipt is bridged to the home chain so that Safenet transaction execution information is available for proof of correctness.
    - Execution receipts are only bridged if a transaction is challenged! This is done to save on gas costs in the optimistic flow.
- Proof of guarantees (or some proxy of the guarantee) needs to happen on chain for the challenge system to work. The guarantees should be "pluggable", allowing core contracts to live on-chain for a while without changes and future guarantees to be added over time.
- While the happy path should try to be as gas-efficient as possible, the case where a settlement gets challenged, particularly the validity proof, does not need to be gas-efficient. This allows us to design extensible patterns in the core contracts that, while gas inefficient, allow the core contracts to have a long lifetime and be extended with new on-chain guarantees and potentially swap out the bridging mechanism.
Governance requirements should be zero on chains other than Ethereum Mainnet. Currently, Safe ecosystem governance, including the SAFE token, lives on Ethereum Mainnet, and it would be a major hurdle to bring these to all other chains.
- We can assume all Safes with the same address across networks are automatically connected if the Safenet guard & settlement engine module are enabled on all those Safes.
- All supported chains have a "reasonable" (i.e., it does not deviate from the actual time) notion of `block.timestamp`, which is **monotonically increasing**.

## Worst Case Scenarios

- If the processor (`relayer` in `SafenetEntryPoint`) key is exposed, then it is possible to drain the approved funds from `liquidityProvider` to entrypoint.
- If no one initiates the settlement for a safenet action on time, the liquidity provided for that Safenet action is lost forever.
If no one executes the settlement on time, the initiator's collateral and the liquidity provided for the Safenet action are lost forever.
- If the settlement was challenged but not executed/finished on time, then the collateral of both the initiator and the challenger and the liquidity provided (if genuine settlement) are lost forever.
If the guard's guarantor doesn't co-sign, the Safenet-enabled Safe account can temporarily experience DOS.
If the LP does not have liquidity available, a similar DOS-like situation occurs as above, with a gas cost loss for the relayer.
- Compromised message bridging can result in the withdrawal of assets from all Safenet-enabled Safe accounts.
Message bridging, if unavailable or not working properly, could result in a potential loss of collateral and fronted funds.
- There are front-running opportunities associated with challenging settlements (you see a challenge for a settlement on settlement chain A for an attestation that also has a settlement on settlement chain B - you can try to front-run the other validator on chain B)
