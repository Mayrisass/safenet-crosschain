// SPDX-License-Identifier: LGPL-3.0
pragma solidity 0.8.28;

contract TestNativeTokenReceiverReverter {
    error TestNativeTokenReceiverReverterError();

    receive() external payable {
        revert TestNativeTokenReceiverReverterError();
    }
}
