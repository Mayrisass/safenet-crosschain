// SPDX-License-Identifier: LGPL-3.0-only
pragma solidity 0.8.26;

struct Debit {
    address depositor;
    address beneficiary;
    address spender;
    address token;
    uint256 amount;
}
