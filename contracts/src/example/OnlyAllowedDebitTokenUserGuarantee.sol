// SPDX-License-Identifier: LGPL-3.0-only
pragma solidity 0.8.28;

import {Attestation} from "../libraries/Attestation.sol";
import {ISafenetGuarantee} from "../interfaces/ISafenetGuarantee.sol";

/* solhint-disable gas-custom-errors */
contract OnlyAllowedDebitTokenUserGuarantee is ISafenetGuarantee {
    /**
     * @notice Mapping to store whether a token is allowed for a particular chain.
     */
    mapping(uint256 chainId => mapping(address token => bool allowed)) public tokens;

    /**
     * @notice Mapping of user guarantee that have been proven.
     */
    mapping(bytes32 attestationHash => bool proven) public provenAttestations;

    /**
     * @param _chainIds The chain IDs for which the tokens are allowed.
     * @param _tokens The tokens that are allowed for corresponding chain IDs.
     */
    constructor(uint256[] memory _chainIds, address[] memory _tokens) {
        require(_chainIds.length == _tokens.length, "ArrayLengthMismatch");
        for (uint256 i = 0; i < _chainIds.length; i++) {
            tokens[_chainIds[i]][_tokens[i]] = true;
        }
    }

    /**
     * @inheritdoc ISafenetGuarantee
     */
    function prove(Attestation.Handle memory attestationHandle, bytes calldata data) external {
        require(!provenAttestations[attestationHandle.attestationHash], "AttestationAlreadyProven");
        (Attestation.AttestationHeader memory attestation, Attestation.Debit[] memory debits) = abi.decode(
            data,
            (Attestation.AttestationHeader, Attestation.Debit[])
        );
        bytes32 calculatedDebitsRoot = Attestation.hashDebits(debits);
        bytes32 calculatedAttestationHash = Attestation.getAttestationHeaderHash(attestation);
        require(attestation.debitsRoot == calculatedDebitsRoot, "InvalidDebitsRoot");
        require(attestationHandle.attestationHash == calculatedAttestationHash, "InvalidAttestationHash");

        // Checking if only allowed tokens are debited from the user's debit account.
        for (uint256 i = 0; i < debits.length; i++) {
            require(tokens[debits[i].chainId][debits[i].token], "TokenNotAllowed");
        }

        provenAttestations[attestationHandle.attestationHash] = true;
    }

    /**
     * @inheritdoc ISafenetGuarantee
     */
    function isAttestationProvenNow(Attestation.Handle memory attestationHandle) external view returns (bool proven) {
        return provenAttestations[attestationHandle.attestationHash];
    }

    /**
     * @notice Check if the contract supports the interface.
     * @param interfaceId The interface ID.
     * @return Whether the contract supports the interface.
     */
    function supportsInterface(bytes4 interfaceId) public pure override returns (bool) {
        return interfaceId == type(ISafenetGuarantee).interfaceId;
    }
}
/* solhint-enable gas-custom-errors */
