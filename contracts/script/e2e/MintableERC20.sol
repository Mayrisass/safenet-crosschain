// SPDX-License-Identifier: LGPL-3.0-only
pragma solidity ^0.8.26;

import {ERC20} from "solady/src/tokens/ERC20.sol";
import {LibString} from "solady/src/utils/LibString.sol";

contract MintableERC20 is ERC20 {
    bytes32 private immutable _SYMBOL;
    uint8 private immutable _DECIMALS;

    constructor(string memory symbol_, uint8 decimals_) {
        _SYMBOL = LibString.toSmallString(symbol_);
        _DECIMALS = decimals_;
    }

    function name() public view override returns (string memory) {
        return symbol();
    }

    function symbol() public view override returns (string memory) {
        return LibString.fromSmallString(_SYMBOL);
    }

    function decimals() public view override returns (uint8) {
        return _DECIMALS;
    }

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }
}
