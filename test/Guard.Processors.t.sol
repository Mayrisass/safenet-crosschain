// SPDX-License-Identifier: LGPL-3.0-only
pragma solidity 0.8.26;

import {Test} from "forge-std/Test.sol";
import {ProcessorManager} from "../src/base/ProcessorManager.sol";
import {Guard} from "../src/Guard.sol";
import {Enum} from "../src/interfaces/IGuard.sol";
import {ISafe} from "../src/interfaces/ISafe.sol";
import {MockSafe} from "./mock/MockSafe.sol";

contract GuardProcessorsTest is Test {
    Account internal $manager;
    Guard internal $guard;

    function setUp() public {
        $manager = makeAccount("manager");
        $guard = new Guard($manager.addr, 0);
    }

    function test_approveProcessor() public {
        Account memory processor = makeAccount("processor");

        assertTrue($guard.processors(processor.addr) == 0, "Processor should not be whitelisted");

        vm.expectEmit(address($guard));
        emit ProcessorManager.ApproveProcessor(processor.addr, block.timestamp);

        vm.prank($manager.addr);
        $guard.approveProcessor(processor.addr);

        assertTrue($guard.processors(processor.addr) == block.timestamp, "Processor should be whitelisted");
    }

    function test_revokeProcessor() public {
        Account memory processor = makeAccount("processor");

        vm.prank($manager.addr);
        $guard.approveProcessor(processor.addr);
        assertTrue($guard.processors(processor.addr) == block.timestamp, "Processor should be whitelisted");

        vm.expectEmit(address($guard));
        emit ProcessorManager.RevokeProcessor(processor.addr);

        vm.prank($manager.addr);
        $guard.revokeProcessor(processor.addr);

        assertTrue($guard.processors(processor.addr) == 0, "Processor should not be whitelisted");
    }

    function test_checkProcessor() public {
        Account memory processor = makeAccount("processor");

        vm.expectRevert(abi.encodeWithSelector(ProcessorManager.InvalidProcessor.selector, processor.addr));
        $guard.checkProcessor(processor.addr);

        vm.prank($manager.addr);
        $guard.approveProcessor(processor.addr);
        assertTrue($guard.processors(processor.addr) == block.timestamp, "Processor should be whitelisted");

        $guard.checkProcessor(processor.addr);
    }

    function test_revert_approveProcessor_noOwner() public {
        Account memory newManager = makeAccount("manager2");
        vm.prank(newManager.addr);
        vm.expectRevert();
        $guard.approveProcessor(newManager.addr);
    }

    function test_revert_revokeProcessor_noOwner() public {
        Account memory newManager = makeAccount("manager2");
        vm.prank(newManager.addr);
        vm.expectRevert();
        $guard.revokeProcessor(newManager.addr);
    }
}
