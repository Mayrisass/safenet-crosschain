// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.26;

import {Script, console} from "forge-std/Script.sol";
import {Paymaster} from "../src/Paymaster.sol";
import {Escrow} from "../src/Escrow.sol";

contract DeployScript is Script {
    function run() public {
        vm.createSelectFork("sepolia");
        vm.startBroadcast(vm.envUint("PRIVATE_KEY"));

        Paymaster paymaster = new Paymaster{salt: bytes32(0)}(
            vm.envAddress("PAYMASTER_OWNER"), vm.envAddress("ENTRYPOINT"), vm.envAddress("SEPOLIA_CCIP_ROUTER")
        );
        console.log("Paymaster: https://sepolia.etherscan.io/address/%s", address(paymaster));

        vm.stopBroadcast();

        vm.createSelectFork("base_sepolia");
        vm.startBroadcast(vm.envUint("PRIVATE_KEY"));

        Escrow escrow = new Escrow{salt: bytes32(0)}(
            address(paymaster),
            vm.envAddress("BASE_SEPOLIA_CCIP_ROUTER"),
            vm.envUint("WITHDRAW_DELAY"),
            vm.envUint("SPENDER_REMOVE_DELAY")
        );
        console.log("Escrow: https://sepolia.basescan.org/address/%s", address(escrow));

        vm.stopBroadcast();
    }
}
