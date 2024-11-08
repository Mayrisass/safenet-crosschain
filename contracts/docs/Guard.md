# Safenet Guard

## Requirements

- [x] Should be a singleton guard (1 guard for all Safes)
- [x] Is ownable
- [x] Maintain a list of valid processors
- [x] Require an additional signature from a processors
  - [x] Should be parsed from the end of `signatures`
  - [x] Check that processor is in the list of valid processors 
- [x] Allow to disable with a time delay (rage quit)
- [x] Tests for happy path

### Open questions
- Signature format
  - @rmeissner proposes to just support ecrecover for processor signature validation for the initial demo

## Overview

The Safenet Guard manages a set of processors that can authorize the execution of Safe transactions. The processors are managed within the Guard. Processors can be approved or revoked by the `manager` set in the Guard. On exection of a Safe transaction the guard checks that a whitelisted processor has signed the transaction. The processor transaction has to be appended to the signatures of the signers of the account.

All accounts use the same instance of the guard. To prevent that the guard can block account access it is possible to execute a transaction after a specific timelimit. For this the account has to call `approveTxWithDelay` with the prediceted transaction hash. Once the delay has passed the transaction can be normally executed. The delay is set on deployment of the guard and cannot be updated. 