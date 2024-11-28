import { deployGuard } from "../deploy";

const { GUARD_MANAGER_ADDRESS, GUARD_DELAY } = process.env;

async function main() {
  const { guard } = await deployGuard({
    manager: GUARD_MANAGER_ADDRESS,
    delay: GUARD_DELAY,
  });
  console.log(`Deployed Guard at ${guard.target}`);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
