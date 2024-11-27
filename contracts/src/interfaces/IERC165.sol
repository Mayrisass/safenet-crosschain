// SPDX-License-Identifier: LGPL-3.0-only
pragma solidity 0.8.26;

/**
 * @title ERC-165 Interface
 */
interface IERC165 {
    /**
     * @notice Check if a contract implements an interface.
     * @param interfaceId The ERC-165 interface identifier.
     * @return supported Whether or not the interface described by the identifier is supported by the contract.
     */
    function supportsInterface(bytes4 interfaceId) external view returns (bool supported);
}
