// SPDX-License-Identifier: LGPL-3.0
pragma solidity ^0.8.20;

import {ISafenetGuarantee} from "../interfaces/ISafenetGuarantee.sol";
import {Attestation} from "../libraries/Attestation.sol";

contract TestProtocolGuarantee {
    bytes32 public constant PROOF = keccak256("PROOF");
    mapping(bytes32 attestationHash => bool) public provenProtocolAttestationHash;

    error InvalidProof();

    function supportsInterface(bytes4 interfaceId) public pure returns (bool) {
        return interfaceId == type(ISafenetGuarantee).interfaceId;
    }

    function prove(Attestation.Handle memory attestationHandle, bytes calldata data) external {
        if (keccak256(data) != PROOF) revert InvalidProof();
        provenProtocolAttestationHash[attestationHandle.attestationHash] = true;
    }

    function isAttestationProvenNow(Attestation.Handle memory attestationHandle) public view returns (bool) {
        return provenProtocolAttestationHash[attestationHandle.attestationHash];
    }
}
