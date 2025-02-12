import { parseAbi } from 'viem'

////////////////////////////////////////////////////////////
// Structs
////////////////////////////////////////////////////////////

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

////////////////////////////////////////////////////////////
// ABIs
////////////////////////////////////////////////////////////

const GuaranteeEngineAbi = parseAbi([
  'event GuaranteeInstalled(address indexed account, address guarantee)',
  'event GuaranteeUninstalled(address indexed account, address guarantee)',
  'event GuaranteeUnregistered(address guarantee, uint256 unregisteredFrom)'
] as const)

const SafenetSetupAbi = parseAbi(['function optIn()'] as const)

const EntryPointAbi = parseAbi([
  'function executeSafenetAction(SafeTx calldata safeTx, Spend[] calldata spends, Debit[] calldata debits, Record[] calldata records, address liquidityProvider) external nonpayable',
  'function sendAttestation(bytes32 attestationHash) external payable',
  'event SafenetAttestation(bytes32 indexed attestationHash, AttestationV1 attestation)',
  'struct SafeTx { address safe; address to; uint256 value; bytes data; uint8 operation; uint256 safeTxGas; uint256 baseGas; uint256 gasPrice; address gasToken; address refundReceiver; bytes signatures; }',
  ...AttestationV1Struct
])

const SettlementEngineAbi = parseAbi([
  'function init(SettlementHeader memory settlement) external payable',
  'function execute(Settlement memory settlement) external',
  'function challenge(bytes32 settlementHash) external payable',
  'function finishChallenge(bytes32 settlementHash) external',
  'event SettlementInitiated(bytes32 settlementHash)',
  'event SettlementChallenged(bytes32 settlementHash, address challenger)',
  'event SettlementProven(bytes32 settlementHash)',
  'event SettlementInvalidated(bytes32 settlementHash)',
  'event SettlementExecuted(bytes32 settlementHash)',
  ...SettlementStruct,
  ...SettlementHeaderStruct
])

const SafenetProtocolGuaranteesAbi = parseAbi([
  'function fees(uint256 chainId, address token) external view returns (address beneficiary, uint256 flat, uint256 ratio)'
])

const SafenetAttestationHandlerAbi = parseAbi(['event SafenetAttestationRecorded(bytes32 attestationHash)'])

const MessageSenderAbi = parseAbi([
  'function getMessageFee(uint256 chainId, address to, bytes calldata data) external view returns (uint256)'
])

export {
  AttestationV1Struct,
  SettlementStruct,
  SettlementHeaderStruct,
  EntryPointAbi,
  SettlementEngineAbi,
  SafenetProtocolGuaranteesAbi,
  GuaranteeEngineAbi,
  SafenetSetupAbi,
  SafenetAttestationHandlerAbi,
  MessageSenderAbi
}
