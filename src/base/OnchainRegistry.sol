// SPDX-License-Identifier: LGPL-3.0
pragma solidity 0.8.26;

contract OnchainRegistry {
    mapping(address => mapping(address => bool)) public contractRestriction;
    mapping(address => mapping(address => mapping(bytes4 => bool))) public contractSelectorRestriction;
    mapping(address => mapping(bytes4 => bool)) public selectorRestriction;

    event ContractRestrictionSet(address indexed counterparty, address indexed contractAddress, bool restricted);
    event ContractSelectorRestrictionSet(
        address indexed counterparty, address indexed contractAddress, bytes4 indexed selector, bool restricted
    );
    event SelectorRestrictionSet(address indexed counterparty, bytes4 indexed selector, bool restricted);

    /**
     * @notice Set contract restriction by a counterparty.
     * @param contractAddress The address of the contract to restrict.
     * @param restricted The restriction status.
     */
    function setContractRestriction(address contractAddress, bool restricted) external {
        contractRestriction[msg.sender][contractAddress] = restricted;
    }

    /**
     * @notice Set contract based selector restriction by a counterparty.
     * @param contractAddress The address of the contract to restrict.
     * @param selector The selector to restrict.
     * @param restricted The restriction status.
     */
    function setContractSelectorRestriction(address contractAddress, bytes4 selector, bool restricted) external {
        contractSelectorRestriction[msg.sender][contractAddress][selector] = restricted;
        emit ContractSelectorRestrictionSet(msg.sender, contractAddress, selector, restricted);
    }

    /**
     * @notice Set selector based restriction by a counterparty.
     * @param selector The selector to restrict.
     * @param restricted The restriction status.
     */
    function setSelectorRestriction(bytes4 selector, bool restricted) external {
        selectorRestriction[msg.sender][selector] = restricted;
        emit SelectorRestrictionSet(msg.sender, selector, restricted);
    }

    /**
     * @notice Get contract restriction status.
     * @param counterparty The counterparty to check.
     * @param contractAddress The address of the contract to check.
     * @return The restriction status.
     */
    function isContractRestricted(address counterparty, address contractAddress) public view returns (bool) {
        return contractRestriction[counterparty][contractAddress];
    }

    /**
     * @notice Get contract based selector restriction status.
     * @param counterparty The counterparty to check.
     * @param contractAddress The address of the contract to check.
     * @param selector The selector to check.
     * @return The restriction status.
     */
    function isContractSelectorRestricted(address counterparty, address contractAddress, bytes4 selector)
        public
        view
        returns (bool)
    {
        return contractSelectorRestriction[counterparty][contractAddress][selector];
    }

    /**
     * @notice Get selector restriction status.
     * @param counterparty The counterparty to check.
     * @param selector The selector to check.
     * @return The restriction status.
     */
    function isSelectorRestricted(address counterparty, bytes4 selector) public view returns (bool) {
        return selectorRestriction[counterparty][selector];
    }

    /**
     * @notice Get restriction status.
     * @param counterparty The counterparty to check.
     * @param contractAddress The address of the contract to check.
     * @param selector The selector to check.
     * @return The restriction status.
     */
    function isRestricted(address counterparty, address contractAddress, bytes4 selector) public view returns (bool) {
        return contractRestriction[counterparty][contractAddress]
            || contractSelectorRestriction[counterparty][contractAddress][selector]
            || selectorRestriction[counterparty][selector];
    }
}
