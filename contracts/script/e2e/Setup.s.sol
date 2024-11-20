// SPDX-License-Identifier: LGPL-3.0-only
pragma solidity ^0.8.26;

import {Script, console} from "@forge-std/Script.sol";
import {DeployScript} from "../Deploy.s.sol";
import {MintableERC20} from "./MintableERC20.sol";
import {SafeContracts, SafeL2} from "./SafeContracts.sol";

contract SetupScript is DeployScript {
    SafeL2 public processorSafe;
    MintableERC20 public usdc;
    MintableERC20 public dai;

    function run() public virtual override {
        super.run();

        uint256 deployerPrivateKey = vm.envUint("DEPLOYER_PRIVATE_KEY");
        uint256 managerPrivateKey = vm.envOr("E2E_GUARD_MANAGER_PRIVATE_KEY", uint256(0));
        address processor = vm.envOr("E2E_PROCESSOR_ADDRESS", address(0));

        if (managerPrivateKey == 0) {
            console.log("No manager private key provided, using deployer as manager");
            managerPrivateKey = deployerPrivateKey;
        }
        require(guard.owner() == vm.addr(managerPrivateKey), "manager != guard.owner");
        if (processor == address(0)) {
            console.log("No processor address provided, using deployer as processor");
            processor = vm.addr(deployerPrivateKey);
        }

        // Create and fund processor account
        vm.broadcast(deployerPrivateKey);
        processorSafe = SafeL2(
            payable(
                SafeContracts.SAFE_PROXY_FACTORY.createProxyWithNonce(
                    address(SafeContracts.SAFE_L2),
                    abi.encodeCall(
                        SafeContracts.SAFE_L2.setup,
                        (
                            SafeContracts.singleOwner(processor),
                            1,
                            address(0),
                            "",
                            address(SafeContracts.COMPATIBILITY_FALLBACK_HANDLER),
                            address(0),
                            0,
                            payable(address(0))
                        )
                    ),
                    0
                )
            )
        );
        console.log("Processor Safe deployed at: %s", address(processorSafe));

        // Create mintable tokens for testing.
        vm.startBroadcast(deployerPrivateKey);
        {
            usdc = new MintableERC20{salt: bytes32(0)}("USDC", 6);
            console.log("USDC deployed at: %s", address(usdc));
            usdc.mint(address(processorSafe), 100000 * (10 ** usdc.decimals()));
            console.log("Processor Safe funded with 100.000,00 USDC");

            dai = new MintableERC20{salt: bytes32(0)}("DAI", 18);
            console.log("DAI deployed at: %s", address(dai));
            dai.mint(address(processorSafe), 100000 * (10 ** dai.decimals()));
            console.log("Processor Safe funded with 100.000,00 DAI");
        }
        vm.stopBroadcast();

        // Configure the guard with the processor.
        vm.broadcast(managerPrivateKey);
        guard.approveProcessor(processor);
        console.log("Approved processor %s on Guard", processor);
    }
}
