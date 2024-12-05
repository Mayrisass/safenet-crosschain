// SPDX-License-Identifier: LGPL-3.0
pragma solidity ^0.8.20;

import {Attestation} from "../libraries/Attestation.sol";

contract TestAttestation {
    function getDomainSeparator(uint256 chainId, address verifyingContract) public pure returns (bytes32) {
        return Attestation.getDomainSeparator(chainId, verifyingContract);
    }

    function getAttestationHash(
        bytes32 domainSeparator,
        Attestation.V1 memory attestation
    ) public pure returns (bytes32) {
        return Attestation.getAttestationHash(domainSeparator, attestation);
    }
}
