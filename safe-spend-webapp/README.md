# Safe Spend

## Deploying Paymaster & Guard

Because the paymaster and guard depend on the co-signer key that is used - everyone will kind of have their own. The easiest way to deploy these is to run the integration test, which will log the contract addresses to standard out:

```
$ (cd integration-test; npm test)
...
deploying Paymaster...
contract (already) deployed to 0x...
...
deploying Guard...
contract (already) deployed to 0x...
...
```

The Pimlico API key can be obtained from the Pimlico dashboard.

## Testing

```
npm run dev
```

And then add `http://localhost:5173` as a Safe app in the UI.
