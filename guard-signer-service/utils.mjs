import { ethers } from "ethers";

export const EIP712_SAFE_TX_TYPE = {
    // "SafeTx(address to,uint256 value,bytes data,uint8 operation,uint256 safeTxGas,uint256 baseGas,uint256 gasPrice,address gasToken,address refundReceiver,uint256 nonce)"
    SafeTx: [
        { type: "address", name: "to" },
        { type: "uint256", name: "value" },
        { type: "bytes", name: "data" },
        { type: "uint8", name: "operation" },
        { type: "uint256", name: "safeTxGas" },
        { type: "uint256", name: "baseGas" },
        { type: "uint256", name: "gasPrice" },
        { type: "address", name: "gasToken" },
        { type: "address", name: "refundReceiver" },
        { type: "uint256", name: "nonce" },
    ],
};
export const calculateSafeTransactionHash = (safeAddress, safeTx, chainId) => {
    return ethers.TypedDataEncoder.hash({ verifyingContract: safeAddress, chainId }, EIP712_SAFE_TX_TYPE, safeTx);
}

export const EIP712_MODULE_TX_TYPE = {
    // "ModuleTx(address to,uint256 value,bytes data,uint8 operation,address module,uint256 nonce)"
    ModuleTx: [
        { type: "address", name: "to" },
        { type: "uint256", name: "value" },
        { type: "bytes", name: "data" },
        { type: "uint8", name: "operation" },
        { type: "address", name: "module" },
        { type: "uint256", name: "nonce" },
    ],
};

export const calculateModuleTransactionHash = (safeAddress, moduleTx, chainId) => {
    return ethers.TypedDataEncoder.hash({ verifyingContract: safeAddress, chainId }, EIP712_MODULE_TX_TYPE, moduleTx);
}

