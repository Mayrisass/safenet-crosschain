// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.26;

import {Script, console} from "forge-std/Script.sol";
import {IERC20} from "forge-std/interfaces/IERC20.sol";
import {Paymaster} from "../src/Paymaster.sol";
import {Escrow} from "../src/Escrow.sol";

contract SetupScript is Script {
    function run() public {
        vm.createSelectFork("sepolia");
        vm.startBroadcast(vm.envUint("PRIVATE_KEY"));

        Paymaster paymaster = Paymaster(payable(vm.envAddress("PAYMASTER_ADDRESS")));

        // Adding stake to Entrypoint and adding some deposit to Paymaster as well.
        paymaster.addStake{value: vm.envUint("PAYMASTER_STAKE_AMOUNT")}(uint32(vm.envUint("PAYMASTER_UNSTAKE_DELAY")));
        IERC20(vm.envAddress("SEPOLIA_USDC")).transfer(address(paymaster), vm.envUint("PAYMASTER_DEPOSIT_AMOUNT"));

        vm.stopBroadcast();

        vm.createSelectFork("base_sepolia");
        // vm.startBroadcast(vm.envUint("PRIVATE_KEY"));

        // Escrow escrow = Escrow(vm.envAddress("ESCROW_ADDRESS"));

        // // Adding a spender for a particular chainlink chain ID and depositing some tokens.
        // escrow.allowSpender(vm.envUint("CHAINLINK_SEPOLIA_CHAINID"), vm.envAddress("SPENDER_ADDRESS"));
        // IERC20(vm.envAddress("BASE_SEPOLIA_USDC")).approve(address(escrow), vm.envUint("ESCROW_DEPOSIT_AMOUNT"));
        // escrow.deposit(vm.envAddress("BASE_SEPOLIA_USDC"), vm.envUint("ESCROW_DEPOSIT_AMOUNT"));

        // vm.stopBroadcast();
    }
}
