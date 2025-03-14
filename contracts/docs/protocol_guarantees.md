# Protocol Guarantees

A protocol guarantee should verify that the basic attestation parameters are set correctly, such as:

1. Fees (amount and beneficiary)
2. Correct account linking (for the MVP, we assume all the safes across networks have the same address.)
3. Spend amount is the same as the debit amount
4. Hashes are correct (inclusion proof for the debit & spend value hashes)
5. The token spend and the token debited are equivalent (i.e. 1:1) in value.

The protocol guarantee is a singleton and is only available on the home chain because it contains fee parameters controlled by the DAO. The Attestation Handler should verify that the protocol guarantee is proven for every challenge.
