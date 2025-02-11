# Safenet Guard

The [Safenet Guard](../src/SafenetGuard.sol) manages a guarantor (i.e. the processor for MVP) that can authorize the execution of Safe transactions. The guarantor is managed within the guard. Guarantor can be changed by the `owner` set in the guard. On execution of a Safe transaction, the guard checks that a guarantor has initiated the transaction (checked based on `tx.origin` or `msgSender` in Safe Transaction). If the `msgSender` is the entrypoint, we skip the check as only the processor can initiate that call in the entrypoint.

All accounts use the same guard instance. To prevent the guard from blocking account access, it is possible to execute a transaction after a specific time limit. For this, the account has to call `approveTxWithDelay` with the predicted transaction hash. Once the delay has passed, the transaction can be executed. The delay is set during the guard's deployment and cannot be updated.
