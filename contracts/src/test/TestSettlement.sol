// SPDX-License-Identifier: LGPL-3.0
pragma solidity ^0.8.20;

import {Settlement} from "../libraries/Settlement.sol";
import {Attestation} from "../libraries/Attestation.sol";

contract TestSettlement {
    function getSettlementHash(
        uint256 chainId,
        address verifyingContract,
        Settlement.V1 memory settlement
    ) public pure returns (bytes32) {
        bytes32 domainSeparator = Settlement.getDomainSeparator(chainId, verifyingContract);
        return Settlement.getSettlementHash(domainSeparator, settlement);
    }

    function getSettlementHeaderHash(
        uint256 chainId,
        address verifyingContract,
        Settlement.V1Header memory settlement
    ) public pure returns (bytes32) {
        bytes32 domainSeparator = Settlement.getDomainSeparator(chainId, verifyingContract);
        return Settlement.getSettlementHeaderHash(domainSeparator, settlement);
    }

    function getDomainSeparator(uint256 chainId, address verifyingContract) public pure returns (bytes32) {
        return Settlement.getDomainSeparator(chainId, verifyingContract);
    }

    function getSettlementFromAttestation(
        bytes32 homeChainDomainSeparator,
        Attestation.V1 memory attestation,
        uint256 debitIndex
    ) public pure returns (Settlement.V1 memory) {
        return Settlement.getSettlementFromAttestation(homeChainDomainSeparator, attestation, debitIndex);
    }
}
