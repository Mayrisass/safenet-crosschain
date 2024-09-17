import { ethers, InterfaceAbi } from "ethers";

import DebitorArtifact from "../../../out/Debitor.sol/Debitor.json";
import IERC20Artifact from "../../../out/IERC20.sol/IERC20.json";
import IEntryPointArtifact from "../../../out/IEntryPoint.sol/IEntryPoint.json";
import OnchainGuardArtifact from "../../../out/OnchainGuard.sol/OnchainGuard.json";
import PaymasterArtifact from "../../../out/Paymaster.sol/Paymaster.json";
import GuardArtifact from "../../../out/Guard.sol/Guard.json";
import SafeGuardSetupArtifact from "../../../out/SafeGuardSetup.sol/SafeGuardSetup.json";

function contractFactory({ abi, bytecode }: { abi: InterfaceAbi; bytecode: { object: string } }) {
  return new ethers.ContractFactory(abi, bytecode);
}

export const PaymasterFactory = contractFactory(PaymasterArtifact);
export const DebitorFactory = contractFactory(DebitorArtifact);
export const GuardFactory = contractFactory(GuardArtifact);
export const GuardSetupFactory = contractFactory(SafeGuardSetupArtifact);
export const OnchainGuardFactory = contractFactory(OnchainGuardArtifact);

function contractInterface({ abi }: { abi: InterfaceAbi }) {
  return new ethers.Interface(abi);
}
export const SafeGuardSetupInterface = contractInterface(SafeGuardSetupArtifact);
export const ERC20Interface = contractInterface(IERC20Artifact);
export const EntryPointInterface = contractInterface(IEntryPointArtifact);
