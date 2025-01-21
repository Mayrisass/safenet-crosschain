// SPDX-License-Identifier: LGPL-3.0
pragma solidity ^0.8.20;

contract TestNativeTokenReceiverReverter {
    receive() external payable {
        revert("TestNativeTokenReceiverReverter: revert");
    }
}
