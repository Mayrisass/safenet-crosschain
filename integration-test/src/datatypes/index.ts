export interface MetaTransaction {
  to: string;
  value?: bigint;
  data?: string;
  operation?: 0;
}

export interface SafeTx {
  to: string;
  value: bigint;
  data: string;
  operation: 0 | 1;
  safeTxGas: bigint;
  baseGas: bigint;
  gasPrice: bigint;
  gasToken: string;
  refundReceiver: string;
  nonce: bigint;
}

export interface UserOperation {
  sender: string;
  factory?: string;
  factoryData?: string;
  nonce: bigint;
  callData: string;
  callGasLimit: bigint;
  verificationGasLimit: bigint;
  preVerificationGas: bigint;
  maxFeePerGas: bigint;
  maxPriorityFeePerGas: bigint;
  paymaster?: string;
  paymasterVerificationGasLimit?: bigint;
  paymasterPostOpGasLimit?: bigint;
  paymasterData?: string;
  signature: string;
}

export interface SpendRequest {
  token: string;
  amount: bigint;
  fund: FundRequest;
  chainId: bigint;
}

export interface FundRequest {
  chainSelector: bigint;
  debitor: string;
  depositor: string;
  token: string;
}

export interface Fund {
  chainId: bigint;
  escrow: string;
  depositor: string;
  token: string;
  amount: bigint;
}

export interface UserOpData {
  token: string;
  amount: bigint;
  funds: Fund[];
  deadline: number;
  maxCost: bigint;
  signature: string;
}

export interface Spend {
  spender: string;
  nonce: bigint;
  token: string;
  amount: bigint;
  funds: Fund[];
  deadline: number;
  maxCost: bigint;
  paymasterVerificationGasLimit: bigint;
  paymasterPostOpGasLimit: bigint;
}

export interface Pending {
  token: string;
  amount: bigint;
  funds: Fund[];
}
