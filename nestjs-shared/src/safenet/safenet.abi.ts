const AttestationV1Struct = [
  'struct Record { uint8 kind; address recorder; bytes data; }',
  'struct Spend { address token; uint256 amount; }',
  'struct Debit { address safe; uint256 chainId; address token; uint256 amount; address feeBeneficiary; uint256 feeAmount; }',
  'struct AttestationV1 { address entryPoint; uint256 timestamp; bytes32 safeTxHash; Spend[] spends; Debit[] debits; Record[] records }'
] as const

export { AttestationV1Struct }
