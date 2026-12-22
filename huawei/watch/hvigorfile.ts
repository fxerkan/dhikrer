import { legacyAppTasks } from '@ohos/hvigor-ohos-plugin';

// build.sh injects an ephemeral signing config (ZK_SIGN) so no keystore password lives in the repo.
const sign = process.env.ZK_SIGN ? { signingConfig: JSON.parse(process.env.ZK_SIGN) } : {};

export default { system: legacyAppTasks, plugins: [], config: { ohos: { overrides: sign } } }
