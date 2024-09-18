// SPDX-License-Identifier: LGPL-3.0-only
pragma solidity 0.8.26;

import {Test} from "forge-std/Test.sol";
import {Guard} from "../src/Guard.sol";
import {Enum} from "../src/interfaces/IGuard.sol";
import {ISafe} from "../src/interfaces/ISafe.sol";
import {MockSafe} from "./mock/MockSafe.sol";

contract GuardOwnableTest is Test {
    Account internal $manager;
    Guard internal $guard;

    function setUp() public {
        $manager = makeAccount("manager");
        $guard = new Guard($manager.addr, 0);
    }

    function test_initializeManager() public view {
        assertTrue($guard.owner() == $manager.addr, "Unexpected manager");
    }

    function test_renounceManager() public {
        address initialManager = $guard.owner();
        assertTrue(initialManager == $manager.addr, "Unexpected initial manager");

        vm.prank($manager.addr);
        $guard.renounceOwnership();

        assertTrue($guard.owner() == address(0), "Unexpected manager");
    }

    function test_changeManager() public {
        Account memory newManager = makeAccount("manager2");

        assertTrue($guard.owner() == $manager.addr, "Unexpected initial manager");

        vm.prank($manager.addr);
        $guard.transferOwnership(newManager.addr);

        assertTrue($guard.owner() == newManager.addr, "Unexpected new manager");
    }

    function test_revert_changeManager_noOwner() public {
        Account memory newManager = makeAccount("manager2");

        assertTrue($guard.owner() == $manager.addr, "Unexpected manager");

        vm.prank(newManager.addr);
        vm.expectRevert();
        $guard.transferOwnership(newManager.addr);

        assertTrue($guard.owner() == $manager.addr, "Unexpected manager");
    }
}
