// SPDX-License-Identifier: LGPL-3.0-only
pragma solidity ^0.8.26;

import {Script, console} from "@forge-std/Script.sol";
import {SafeSingletonDeployer} from "@safe-singleton-deployer-sol/SafeSingletonDeployer.sol";
import {Guard} from "@/Guard.sol";

contract DeployScript is Script {
    Guard public guard;

    function run() public virtual {
        uint256 deployerPrivateKey = vm.envUint("DEPLOYER_PRIVATE_KEY");
        address manager = vm.envOr("GUARD_MANAGER_ADDRESS", address(0));
        uint256 delay = vm.envOr("GUARD_DELAY", uint256(7 days));

        if (manager == address(0)) {
            console.log("No manager address provided, using deployer as manager");
            manager = vm.addr(deployerPrivateKey);
        }

        bytes memory args = abi.encode(manager, delay);
        console.log("ABI-Encoded constructor params for verification:");
        console.logBytes(bytes(args));

        guard = Guard(
            SafeSingletonDeployer.computeAddress({creationCode: type(Guard).creationCode, args: args, salt: bytes32(0)})
        );

        if (address(guard).code.length == 0) {
            SafeSingletonDeployer.broadcastDeploy({
                deployerPrivateKey: deployerPrivateKey,
                creationCode: type(Guard).creationCode,
                args: args,
                salt: bytes32(0)
            });
            console.log("Guard deployed at: %s", address(guard));
        } else {
            console.log("Guard already deployed at: %s", address(guard));
        }
    }
}
