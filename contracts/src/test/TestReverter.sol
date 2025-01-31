// SPDX-License-Identifier: LGPL-3.0
pragma solidity 0.8.28;

contract TestReverter {
    error TestReverterError();

    function doRevert() external pure {
        revert TestReverterError();
    }
}
