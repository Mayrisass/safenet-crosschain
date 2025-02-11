# Safenet Contracts Style Guide

We try to keep this document to a minimum and automate as much as possible, however there are some rules that are not easy to automate.

## Solidity

We use [solhint](https://protofire.github.io/solhint/) with the recommended configuration, which follows the [Consensys Best Practices](https://github.com/ConsenSys/smart-contract-best-practices#recommendations-for-smart-contract-security-in-solidity) with a couple of additional rules.

Additional rules:

1. If the variable shadows an existing variable in the constructor, prefix the constructor variable with an underscore or use a different name.

Good:

```solidity
uint256 state;

constructor(uint256 _state) {
    state = _state;
}

constructor(uint256 initialState) {
    state = initialState;
}
```

Bad:

```solidity
uint256 state;

constructor(uint256 state_) {
    state = state_;
}
```

2. For contract state variables that are upgradeable, follow the `setVariableName` naming convention for function that is used to update the state variable:

Good:

```solidity
function setState(uint256 newState) external {
    state = newState;
}
```

Bad:

```solidity
function updateState(uint256 newState) external {
    state = newState;
}
```

3. For contract state variables that are upgradeable behind a delay, follow the following conventions.

- The state variable should be named `variableName`.
- The struct with the update config `VariableNameUpdateConfig`.
- The temporary variable that is used to store the new value should be named `scheduledVariableNameUpdate`.
- The function that is used to schedule the update should be named `scheduleVariableNameUpdate`.
- The function that is used to finalize the update should be named `finalizeVariableNameUpdate`.

4. For contracts which have `Ownable` inherited, or has a role which plays as an `owner`, try to keep the same name instead of `manager`, `DAO`, or any other synonym.

### Automated Check

To test the code against the automated rules, run:

```
npm run lint:sol
```

## Typescript

We use a monorepo-wide ESLint configuration.

To test the code against the automated rules, run:

```
npm run lint:ts
```

## Notes

When running the npm scripts from the root, include the workspace name in the command.

Example:

```
npm run lint:sol -w contracts
```
