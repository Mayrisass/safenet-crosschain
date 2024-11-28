import type { AddressLike, BigNumberish, BytesLike, Signer, TypedDataDomain, TypedDataField } from "ethers";
import { ethers } from "hardhat";

export enum Operation {
  Call = 0,
  DelegateCall = 1,
}

export type SafeTx = {
  to: AddressLike;
  value: BigNumberish;
  data: BytesLike;
  operation: Operation;
  safeTxGas: BigNumberish;
  baseGas: BigNumberish;
  gasPrice: BigNumberish;
  gasToken: AddressLike;
  refundReceiver: AddressLike;
  nonce: BigNumberish;
};

export type SignedSafeTx = Omit<SafeTx, "nonce"> & {
  signatures: BytesLike;
};

export async function execTransactionParameters(tx: SignedSafeTx): Promise<unknown[]> {
  return [
    await ethers.resolveAddress(tx.to),
    tx.value,
    tx.data,
    tx.operation,
    tx.safeTxGas,
    tx.baseGas,
    tx.gasPrice,
    await ethers.resolveAddress(tx.gasToken),
    await ethers.resolveAddress(tx.refundReceiver),
    tx.signatures,
  ];
}

async function safeTx712Parameters(safe: AddressLike, tx: SafeTx): Promise<[
  TypedDataDomain,
  Record<string, TypedDataField[]>,
  Record<string, unknown>,
]> {
  const { chainId } = await ethers.provider.getNetwork();
  return [
    {
      chainId,
      verifyingContract: await ethers.resolveAddress(safe),
    },
    {
      SafeTx: [
        { name: "to", type: "address" },
        { name: "value", type: "uint256" },
        { name: "data", type: "bytes" },
        { name: "operation", type: "uint8" },
        { name: "safeTxGas", type: "uint256" },
        { name: "baseGas", type: "uint256" },
        { name: "gasPrice", type: "uint256" },
        { name: "gasToken", type: "address" },
        { name: "refundReceiver", type: "address" },
        { name: "nonce", type: "uint256" },
      ],
    },
    {
      ...tx,
      to: await ethers.resolveAddress(tx.to),
      gasToken: await ethers.resolveAddress(tx.gasToken),
      refundReceiver: await ethers.resolveAddress(tx.refundReceiver),
    },
  ];
}

export async function getSafeTxHash(safe: AddressLike, tx: SafeTx): Promise<BytesLike> {
  return ethers.TypedDataEncoder.hash(...await safeTx712Parameters(safe, tx));
}

export async function signSafeTx(signer: Signer, safe: AddressLike, tx: SafeTx): Promise<BytesLike> {
  return await signer.signTypedData(...await safeTx712Parameters(safe, tx));
}
