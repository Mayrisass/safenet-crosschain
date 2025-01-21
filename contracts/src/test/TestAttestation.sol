// SPDX-License-Identifier: LGPL-3.0
pragma solidity ^0.8.20;

import {Attestation} from "../libraries/Attestation.sol";

contract TestAttestation {
    function getAttestationHash(
        uint256 chainId,
        address verifyingContract,
        Attestation.V1 memory attestation
    ) public pure returns (bytes32) {
        bytes32 domainSeparator = Attestation.getDomainSeparator(chainId, verifyingContract);
        return Attestation.getAttestationHash(domainSeparator, attestation);
    }

    function getDebitHash(Attestation.Debit memory debit) public pure returns (bytes32) {
        return Attestation.hashDebit(debit);
    }
}
