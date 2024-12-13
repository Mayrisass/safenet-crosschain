// SPDX-License-Identifier: LGPL-3.0
pragma solidity ^0.8.20;

/**
 * @title Safenet Attestation Handler Interface
 * @notice Attestation handler for collecting recorded attestation from other Safenet supported chains.
 */
interface ISafenetAttestationHandler {
    /**
     * @notice Event emitted when a new message channel is trusted.
     * @param chainId The ID of the originating attestations.
     * @param entryPoint The address of the entry point of the originating attestations.
     * @param messageChannel The trusted message channel.
     */
    event MessageChannelTrusted(uint256 chainId, address entryPoint, address messageChannel);

    /**
     * @notice Event for a recorded attestation.
     * @param attestationHash The hash of the attestation.
     */
    event SafenetAttestationRecorded(bytes32 attestationHash);

    /**
     * @notice Trusts a message channel for receiving recorded attestations from a specific entry point and chain.
     * @dev Note that only one channel can be trusted for a particular entry point and chain. In order to disable all
     *      messages for an entry point and chain, the message channel can be set to `address(0)`.
     * @param chainId The ID of the originating attestations.
     * @param entryPoint The address of the entry point of the originating attestations.
     * @param messageChannel The address of the message channel to trust.
     */
    function trustMessageChannel(uint256 chainId, address entryPoint, address messageChannel) external;
}
