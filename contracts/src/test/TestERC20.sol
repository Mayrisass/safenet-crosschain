// SPDX-License-Identifier: LGPL-3.0
pragma solidity ^0.8.22;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

contract TestERC20 is ERC20 {
    constructor() ERC20("SafenetToken", "NET") {
        _mint(msg.sender, 100 ether);
    }

    function mint(address to, uint256 amount) public {
        _mint(to, amount);
    }
}

contract TestRevertingERC20 is ERC20 {
    constructor() ERC20("SafenetRevertingToken", "RNET") {
        _mint(msg.sender, 100 ether);
    }

    function transfer(address to, uint256 amount) public override returns (bool) {
        revert("Reverting");
    }
}

contract TestERC20WithReturnData is ERC20 {
    constructor() ERC20("SafenetRevertingTokenWithReturnData", "RRNET") {
        _mint(msg.sender, 100 ether);
    }

    function transfer(address to, uint256 amount) public pure override returns (bool) {
        return false;
    }
}

contract TestERC20WithGibberishReturnData {
    string public name;
    string public symbol;
    uint8 public decimals;

    constructor() {
        name = "SafenetRevertingTokenWithGibberishReturnData";
        symbol = "RRNET";
        decimals = 18;
    }

    function transfer(address to, uint256 amount) public pure returns (bytes memory) {
        return bytes("Gibberish");
    }
}
