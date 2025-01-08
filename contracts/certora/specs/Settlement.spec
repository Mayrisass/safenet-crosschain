methods {
    // SettlementHarness Functions
    function getSettlementHash(bytes32, Settlement.V1) external returns (bytes32) envfree;
    function settlementDataHash(Settlement.V1) external returns (bytes32) envfree;
}

// This rule verifies that the getAttestationHash function is injective.
// This means that if the hashes of two attestations are equal with the same domain, then the attestations themselves should be the same as well.
rule settlementHashIsInjective(bytes32 domainSeparator1, bytes32 domainSeparator2, Settlement.V1 settlement1, Settlement.V1 settlement2) {
    bytes32 settlementHash1 = getSettlementHash(domainSeparator1, settlement1);
    bytes32 settlementHash2 = getSettlementHash(domainSeparator2, settlement2);

    bytes32 settlementDataHash1 = settlementDataHash(settlement1);
    bytes32 settlementDataHash2 = settlementDataHash(settlement2);

    assert 
      (settlementHash1 == settlementHash2) == (domainSeparator1 == domainSeparator2 && settlementDataHash1 == settlementDataHash2),
      "Settlement hash collision";
}
