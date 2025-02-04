const AttestationV1Struct = [
  'struct Record { uint8 kind; address recorder; bytes data; }',
  'struct Spend { address token; uint256 amount; }',
  'struct Debit { uint256 chainId; address safe; address token; uint256 amount; address feeBeneficiary; uint256 feeAmount; }',
  'struct AttestationV1 { address entryPoint; address safe; uint256 timestamp; bytes32 safeTxHash; address liquidityProvider; Spend[] spends; Debit[] debits; Record[] records; }'
] as const

const SettlementStruct = [
  'struct Settlement { bytes32 attestationHash; uint256 attestationTimestamp; uint256 debitIndex; Debit debit; address liquidityProvider; }',
  'struct Debit { uint256 chainId; address safe; address token; uint256 amount; address feeBeneficiary; uint256 feeAmount; }'
] as const

const SettlementHeaderStruct = [
  'struct SettlementHeader { bytes32 attestationHash; uint256 attestationTimestamp; uint256 debitIndex; bytes32 debitRootHash; address liquidityProvider; }'
] as const

export { AttestationV1Struct, SettlementStruct, SettlementHeaderStruct }
