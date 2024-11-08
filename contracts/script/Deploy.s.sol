// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.26;

import {Script, console} from "forge-std/Script.sol";
import {SafeSingletonDeployer} from "@safe-singleton-deployer-sol/SafeSingletonDeployer.sol";
import {Guard} from "../src/Guard.sol";

contract DeployScript is Script {
    function run() public {
        uint256 deployerPrivateKey = vm.envUint("PRIVATE_KEY");
        address manager = vm.envOr("GUARD_MANAGER_ADDRESS", vm.addr(deployerPrivateKey));
        uint256 defaultDelay = 7 days;
        uint256 delay = vm.envOr("GUARD_DELAY", defaultDelay);

        if (manager == vm.addr(deployerPrivateKey)) {
            console.log("No manager address provided, using deployer as manager");
        }

        console.log("ABI-Encoded constructor params for verification:\n");
        console.logBytes(abi.encode(manager, delay));
        address guard = SafeSingletonDeployer.broadcastDeploy({
            deployerPrivateKey: deployerPrivateKey,
            creationCode: type(Guard).creationCode,
            args: abi.encode(manager, delay),
            salt: bytes32("0x1234")
        });

        console.log("Guard deployed at", guard);
    }
}
