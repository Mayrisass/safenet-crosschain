import { ISafenetAttestationHandler } from '../../typechain-types'

function getProtocolChangeStructFromContractOutput(
  protocolGuaranteesArray: ISafenetAttestationHandler.ProtocolGuaranteesConfigStructOutput
): ISafenetAttestationHandler {
  return {
    protocolGuarantees: protocolGuaranteesArray[0],
    timestamp: protocolGuaranteesArray[1]
  }
}

export { getProtocolChangeStructFromContractOutput }
