methods {
    function isGuaranteeInstalled(address, address) external returns (bool) envfree;
}

// This rule ensures that only an account can modify its guarantee configuration. In practice, this
// means that no one other than the account can decide which guarantees need to be proven as part
// of an attestation verification - not even the Safe DAO.
rule guaranteesOnlyConfiguredByAccount(address account, address guarantee) {
    bool wasInstalled = isGuaranteeInstalled(account, guarantee);

    method f;
    env e;
    calldataarg args;
    f(e, args);

    assert isGuaranteeInstalled(account, guarantee) != wasInstalled
        => e.msg.sender == account
        && (
            f.selector == sig:installGuarantee(address).selector
            || f.selector == sig:uninstallGuarantee(address).selector
        );
}

/// Unit test rule that ensures that it is impossible to install a guarantee that isn't registered.
/// That is, that a guarantee must be registered at the time of installation. Note that it is
/// possible for a user to have an unregistered guarantee installed (if the guarantee is
/// unregistered after installation).
rule onlyInstallRegisteredGuarantees(address guarantee) {
    env ei;
    installGuarantee@withrevert(ei, guarantee);
    bool installed = !lastReverted;

    env er;
    require er.block.timestamp == ei.block.timestamp;
    bool registered = isGuaranteeRegistered(er, guarantee);

    assert installed => registered;
}
