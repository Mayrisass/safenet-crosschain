methods {
    // AttestationHarness Functions
    function getAttestationHash(bytes32, Attestation.V1) external returns (bytes32) envfree;
    function attestationDataHash(Attestation.V1) external returns (bytes32) envfree;
}

// This rule verifies that the getAttestationHash function is injective.
// This means that if the hashes of two attestations are equal with the same domain, then the attestations themselves should be the same as well.
rule attestationHashIsInjective(bytes32 d1, bytes32 d2, Attestation.V1 a1, Attestation.V1 a2) {
    bytes32 attestationHash1 = getAttestationHash(d1, a1);
    bytes32 attestationHash2 = getAttestationHash(d2, a2);

    bytes32 attestationDataHash1 = attestationDataHash(a1);
    bytes32 attestationDataHash2 = attestationDataHash(a2);

    assert (attestationHash1 == attestationHash2) == (d1 == d2 && attestationDataHash1 == attestationDataHash2);
}
