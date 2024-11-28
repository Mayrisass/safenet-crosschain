import Safe from "@safe-global/safe-contracts/build/artifacts/contracts/Safe.sol/Safe.json";
import SafeL2 from "@safe-global/safe-contracts/build/artifacts/contracts/SafeL2.sol/SafeL2.json";
import SimulateTxAccessor from "@safe-global/safe-contracts/build/artifacts/contracts/accessors/SimulateTxAccessor.sol/SimulateTxAccessor.json";
import CompatibilityFallbackHandler from "@safe-global/safe-contracts/build/artifacts/contracts/handler/CompatibilityFallbackHandler.sol/CompatibilityFallbackHandler.json";
import CreateCall from "@safe-global/safe-contracts/build/artifacts/contracts/libraries/CreateCall.sol/CreateCall.json";
import MultiSend from "@safe-global/safe-contracts/build/artifacts/contracts/libraries/MultiSend.sol/MultiSend.json";
import MultiSendCallOnly from "@safe-global/safe-contracts/build/artifacts/contracts/libraries/MultiSendCallOnly.sol/MultiSendCallOnly.json";
import SafeMigration from "@safe-global/safe-contracts/build/artifacts/contracts/libraries/SafeMigration.sol/SafeMigration.json";
import SafeToL2Migration from "@safe-global/safe-contracts/build/artifacts/contracts/libraries/SafeToL2Migration.sol/SafeToL2Migration.json";
import SafeToL2Setup from "@safe-global/safe-contracts/build/artifacts/contracts/libraries/SafeToL2Setup.sol/SafeToL2Setup.json";
import SignMessageLib from "@safe-global/safe-contracts/build/artifacts/contracts/libraries/SignMessageLib.sol/SignMessageLib.json";
import SafeProxyFactory from "@safe-global/safe-contracts/build/artifacts/contracts/proxies/SafeProxyFactory.sol/SafeProxyFactory.json";
import type { Contract } from "ethers";
import { ethers } from "hardhat";

import { deterministicDeployment } from "./util/create2";

async function deployArtifact({ abi, bytecode }: { abi: any[]; bytecode: string }, args: unknown[] = []) {
  const factory = await ethers.getContractFactory(abi, bytecode);
  return await deterministicDeployment(factory, args) as Contract;
}

export async function deploy() {
  const safe = await deployArtifact(Safe);
  const safeL2 = await deployArtifact(SafeL2);
  const simulateTxAccessor = await deployArtifact(SimulateTxAccessor);
  const compatibilityFallbackHandler = await deployArtifact(CompatibilityFallbackHandler);
  const createCall = await deployArtifact(CreateCall);
  const multiSend = await deployArtifact(MultiSend);
  const multiSendCallOnly = await deployArtifact(MultiSendCallOnly);
  const safeMigration = await deployArtifact(SafeMigration, [
    safe.target,
    safeL2.target,
    compatibilityFallbackHandler.target,
  ]);
  const safeToL2Migration = await deployArtifact(SafeToL2Migration);
  const safeToL2Setup = await deployArtifact(SafeToL2Setup);
  const signMessageLib = await deployArtifact(SignMessageLib);
  const safeProxyFactory = await deployArtifact(SafeProxyFactory);

  return {
    safe,
    safeL2,
    simulateTxAccessor,
    compatibilityFallbackHandler,
    createCall,
    multiSend,
    multiSendCallOnly,
    safeMigration,
    safeToL2Migration,
    safeToL2Setup,
    signMessageLib,
    safeProxyFactory,
  };
}
