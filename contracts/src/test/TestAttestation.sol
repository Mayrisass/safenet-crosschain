// SPDX-License-Identifier: LGPL-3.0
pragma solidity ^0.8.20;

import {Attestation} from "../libraries/Attestation.sol";

contract TestAttestation {
    function getDomainSeparator(uint256 chainId, address verifyingContract) public pure returns (bytes32) {
        return Attestation.getDomainSeparator(chainId, verifyingContract);
    }

    function hashSpends(Attestation.Spend[] memory spends) public pure returns (bytes32) {
        return Attestation.hashSpends(spends);
    }

    function hashDebits(Attestation.Debit[] memory debits) public pure returns (bytes32) {
        return Attestation.hashDebits(debits);
    }

    function hashRecords(Attestation.Record[] memory records) public pure returns (bytes32) {
        return Attestation.hashRecords(records);
    }

    function hashDebit(Attestation.Debit memory debit) public pure returns (bytes32) {
        return Attestation.hashDebit(debit);
    }

    function getAttestationHash(
        uint256 chainId,
        address verifyingContract,
        Attestation.V1 memory attestation
    ) public pure returns (bytes32) {
        bytes32 domainSeparator = Attestation.getDomainSeparator(chainId, verifyingContract);
        return Attestation.getAttestationHash(domainSeparator, attestation);
    }

    function getAttestationHeaderHash(
        Attestation.AttestationHeader memory attestationHeader
    ) public pure returns (bytes32) {
        return Attestation.getAttestationHeaderHash(attestationHeader);
    }
}
