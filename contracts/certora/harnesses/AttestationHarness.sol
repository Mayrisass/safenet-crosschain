// SPDX-License-Identifier: LGPL-3.0
pragma solidity ^0.8.20;

import {Attestation} from "../../src/libraries/Attestation.sol";

contract AttestationHarness {
    function getAttestationHash(
        bytes32 domainSeparator,
        Attestation.V1 memory attestation
    ) public pure returns (bytes32) {
        return Attestation.getAttestationHash(domainSeparator, attestation);
    }

    function attestationDataHash(Attestation.V1 memory attestation) public pure returns (bytes32) {
        return keccak256(abi.encode(attestation));
    }
}
