# User Guarantees Handler

The Safenet user guarantees handler contract is an on-chain registry of verifiable Safenet guarantees. This contract lives on the Safenet home chain and is also responsible for tracking ongoing verification flows and account configuration.

Key functionalities:
- Registration and unregistration of guarantees (owner only)
- Installation and uninstallation of guarantees by users
- Proof verification for guarantees
- Tracking of proven guarantees per attestation
- Management of account configurations

Registration and unregistration of guarantees are not behind a delay, as they don't affect anything except the users' ability to install them. It also doesn't affect any pending attestations because we explicitly decided against requiring a guarantee to be registered to prove an attestation (otherwise, it could be an attack vector).

Therefore, we don't need to delay registering or unregistering the guarantees; the only purpose of registration now is to foolproof the engine so that a user cannot install a guarantee the processor doesn't know how to prove.

The only thing that affects attestations is the user's configuration, and this relationship should be managed by the processor. It should validate and sign or not sign any configuration changes.
