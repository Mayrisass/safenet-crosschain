// SPDX-License-Identifier: LGPL-3.0
pragma solidity ^0.8.20;

contract TestReverter {
    function doRevert() external pure {
        revert("TestReverter: revert");
    }
}
