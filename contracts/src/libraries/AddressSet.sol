// SPDX-License-Identifier: LGPL-3.0
pragma solidity ^0.8.20;

/**
 * @title Address Set
 * @dev A set of addresses with O(1) insertion, removal, membership check, and cardinal retrieval.
 */
library AddressSet {
    /**
     * @notice The data structure representing the address set.
     * @custom:member cardinal The cardinal; the number of elements in the set. The set keeps track of this value to
     *                allow for O(1) cardinal retrieval.
     * @custom:member values The mapping of addresses included in the set.
     */
    struct Data {
        uint256 cardinal;
        mapping(address value => bool member) values;
    }

    /**
     * @notice Insert an address into the set.
     * @param self The address set to insert into.
     * @param value The address to insert.
     * @return added Whether or not the address was added to the set, or if it was already present.
     */
    function insert(Data storage self, address value) internal returns (bool added) {
        if (self.values[value]) {
            return false;
        }

        self.values[value] = true;
        // Use of unchecked addition is sound. The set can only contain up to `2^160` elements, meaning that the
        // `uint256` {cardinal} can never overflow.
        unchecked {
            self.cardinal++;
        }

        return true;
    }

    /**
     * @notice Removes an element from the set.
     * @param self The address set to remove from.
     * @param value The address to remove.
     * @return removed Whether or not the address was removed to the set, or if it was not there to begin with.
     */
    function remove(Data storage self, address value) internal returns (bool removed) {
        if (!self.values[value]) {
            return false;
        }

        self.values[value] = false;
        // Use of unchecked subtraction is sound. Removing a value implies a {cardinal} is non-zero.
        unchecked {
            self.cardinal--;
        }

        return true;
    }
}
