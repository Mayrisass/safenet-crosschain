import { ethers } from "ethers";

import { MetaTransaction, SafeTx, SpendRequest, UserOperation } from "./datatypes";
import { JsonRpc } from "./util/jsonrpc";

export class Paymaster extends JsonRpc {
  cosignTransaction(safe: string, transaction: SafeTx, chainId: bigint): Promise<string> {
    return this.send("paymaster_cosignSafeTransaction", [
      safe,
      {
        ...transaction,
        value: ethers.toBeHex(transaction.value),
        safeTxGas: ethers.toBeHex(transaction.safeTxGas),
        baseGas: ethers.toBeHex(transaction.baseGas),
        gasPrice: ethers.toBeHex(transaction.gasPrice),
        nonce: ethers.toBeHex(transaction.nonce),
      },
      ethers.toBeHex(chainId),
    ]);
  }

  async getUserOpPaymasterAndData(
    userOpRequest: UserOperation,
    spend: SpendRequest,
  ): Promise<{ userOp: UserOperation; releaseFunds: MetaTransaction }> {
    const { userOp, releaseFunds } = await this.send("paymaster_getUserOpPaymasterAndData", [
      {
        ...userOpRequest,
        nonce: ethers.toBeHex(userOpRequest.nonce),
        callGasLimit: ethers.toBeHex(userOpRequest.callGasLimit),
        verificationGasLimit: ethers.toBeHex(userOpRequest.verificationGasLimit),
        preVerificationGas: ethers.toBeHex(userOpRequest.preVerificationGas),
        maxFeePerGas: ethers.toBeHex(userOpRequest.maxFeePerGas),
        maxPriorityFeePerGas: ethers.toBeHex(userOpRequest.maxPriorityFeePerGas),
        paymasterVerificationGasLimit: undefined,
        paymasterPostOpGasLimit: undefined,
      },
      {
        ...spend,
        amount: ethers.toBeHex(spend.amount),
        fund: {
          ...spend.fund,
          chainSelector: ethers.toBeHex(spend.fund.chainSelector),
        },
        chainId: ethers.toBeHex(spend.chainId),
      },
    ]);

    return {
      userOp: {
        ...userOp,
        nonce: BigInt(userOp.nonce),
        callGasLimit: BigInt(userOp.callGasLimit),
        verificationGasLimit: BigInt(userOp.verificationGasLimit),
        preVerificationGas: BigInt(userOp.preVerificationGas),
        maxFeePerGas: BigInt(userOp.maxFeePerGas),
        maxPriorityFeePerGas: BigInt(userOp.maxPriorityFeePerGas),
        paymasterVerificationGasLimit: BigInt(userOp.paymasterVerificationGasLimit),
        paymasterPostOpGasLimit: BigInt(userOp.paymasterPostOpGasLimit),
      },
      releaseFunds: {
        ...releaseFunds,
        value: BigInt(releaseFunds.value),
      },
    };
  }
}
