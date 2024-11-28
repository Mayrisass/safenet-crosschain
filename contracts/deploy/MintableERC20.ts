import { ethers } from "hardhat";

import { deterministicDeployment } from "./util/create2";

export type DeployOptions = {
  symbol: string;
  decimals?: number;
};

export async function deploy({ symbol, decimals }: DeployOptions) {
  decimals = decimals ?? 18;

  const MintableERC20 = await ethers.getContractFactory("MintableERC20");
  const token = await deterministicDeployment(MintableERC20, [symbol, decimals]);

  return {
    options: { symbol, decimals },
    token,
  };
}
