// SPDX-License-Identifier: LGPL-3.0
pragma solidity ^0.8.20;

import {Settlement} from "../../src/libraries/Settlement.sol";

contract SettlementHarness {
    function getSettlementHash(bytes32 domainSeparator, Settlement.V1 memory settlement) public pure returns (bytes32) {
        return Settlement.getSettlementHash(domainSeparator, settlement);
    }

    function settlementDataHash(Settlement.V1 memory settlement) public pure returns (bytes32) {
        return keccak256(abi.encode(settlement));
    }
}
