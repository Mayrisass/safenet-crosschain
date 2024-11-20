// SPDX-License-Identifier: LGPL-3.0-only
pragma solidity ^0.8.26;

import {Safe} from "@safe-smart-account/SafeL2.sol";
import {SafeL2} from "@safe-smart-account/SafeL2.sol";
import {SimulateTxAccessor} from "@safe-smart-account/accessors/SimulateTxAccessor.sol";
import {CompatibilityFallbackHandler} from "@safe-smart-account/handler/CompatibilityFallbackHandler.sol";
import {CreateCall} from "@safe-smart-account/libraries/CreateCall.sol";
import {MultiSend} from "@safe-smart-account/libraries/MultiSend.sol";
import {MultiSendCallOnly} from "@safe-smart-account/libraries/MultiSendCallOnly.sol";
import {SafeMigration} from "@safe-smart-account/libraries/SafeMigration.sol";
import {SafeToL2Migration} from "@safe-smart-account/libraries/SafeToL2Migration.sol";
import {SafeToL2Setup} from "@safe-smart-account/libraries/SafeToL2Setup.sol";
import {SignMessageLib} from "@safe-smart-account/libraries/SignMessageLib.sol";
import {SafeProxyFactory} from "@safe-smart-account/proxies/SafeProxyFactory.sol";

library SafeContracts {
    CompatibilityFallbackHandler constant COMPATIBILITY_FALLBACK_HANDLER =
        CompatibilityFallbackHandler(0xfd0732Dc9E303f09fCEf3a7388Ad10A83459Ec99);
    CreateCall constant CREATE_CALL = CreateCall(0x9b35Af71d77eaf8d7e40252370304687390A1A52);
    MultiSend constant MULTI_SEND = MultiSend(0x38869bf66a61cF6bDB996A6aE40D5853Fd43B526);
    MultiSendCallOnly constant MULTI_SEND_CALL_ONLY = MultiSendCallOnly(0x9641d764fc13c8B624c04430C7356C1C7C8102e2);
    Safe constant SAFE = Safe(payable(0x41675C099F32341bf84BFc5382aF534df5C7461a));
    SafeL2 constant SAFE_L2 = SafeL2(payable(0x29fcB43b46531BcA003ddC8FCB67FFE91900C762));
    SafeMigration constant SAFE_MIGRATION = SafeMigration(0x526643F69b81B008F46d95CD5ced5eC0edFFDaC6);
    SafeProxyFactory constant SAFE_PROXY_FACTORY = SafeProxyFactory(0x4e1DCf7AD4e460CfD30791CCC4F9c8a4f820ec67);
    SafeToL2Migration constant SAFE_TO_L2_MIGRATION = SafeToL2Migration(0xfF83F6335d8930cBad1c0D439A841f01888D9f69);
    SafeToL2Setup constant SAFE_TO_L2_SETUP = SafeToL2Setup(0xBD89A1CE4DDe368FFAB0eC35506eEcE0b1fFdc54);
    SignMessageLib constant SIGN_MESSAGE_LIB = SignMessageLib(0xd53cd0aB83D845Ac265BE939c57F53AD838012c9);
    SimulateTxAccessor constant SIMULATE_TX_ACCESSOR = SimulateTxAccessor(0x3d4BA2E0884aa488718476ca2FB8Efc291A46199);

    function singleOwner(address owner) internal pure returns (address[] memory owners) {
        owners = new address[](1);
        owners[0] = owner;
    }
}
