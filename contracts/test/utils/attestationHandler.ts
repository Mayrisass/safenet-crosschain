import { ISafenetAttestationHandler } from '../../typechain-types'

function getProtocolGuaranteesUpdateConfigStructFromContractOutput(
  protocolGuaranteesArray: ISafenetAttestationHandler.ProtocolGuaranteesUpdateConfigStructOutput
): ISafenetAttestationHandler.ProtocolGuaranteesUpdateConfigStruct {
  return {
    protocolGuarantees: protocolGuaranteesArray[0],
    timestamp: protocolGuaranteesArray[1]
  }
}

function getUserGuaranteesUpdateConfigStructFromContractOutput(
  userGuaranteesArray: ISafenetAttestationHandler.UserGuaranteesHandlerUpdateConfigStructOutput
): ISafenetAttestationHandler.UserGuaranteesHandlerUpdateConfigStruct {
  return {
    userGuaranteesHandler: userGuaranteesArray[0],
    timestamp: userGuaranteesArray[1]
  }
}

function getEntryPointsUpdateConfigStructFromContractOutput(
  entryPointsArray: ISafenetAttestationHandler.EntryPointsUpdateConfigStructOutput
): ISafenetAttestationHandler.EntryPointsUpdateConfigStruct {
  return {
    entryPoint: entryPointsArray[0],
    timestamp: entryPointsArray[1]
  }
}

export {
  getProtocolGuaranteesUpdateConfigStructFromContractOutput,
  getUserGuaranteesUpdateConfigStructFromContractOutput,
  getEntryPointsUpdateConfigStructFromContractOutput
}
