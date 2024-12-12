// SPDX-License-Identifier: LGPL-3.0
pragma solidity ^0.8.20;

import {IRecorder} from "../interfaces/IRecorder.sol";

contract TestRecorder is IRecorder {
    uint8 public counter;

    function record(bytes memory data) external override returns (bytes memory result) {
        bytes memory reverse = new bytes(data.length);
        for (uint256 i = 0; i < data.length; i++) {
            reverse[i] = data[data.length - i - 1];
        }
        return abi.encodePacked(counter++, reverse);
    }
}
