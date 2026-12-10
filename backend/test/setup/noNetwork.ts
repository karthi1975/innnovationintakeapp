// A global network guard for the unit suite (QA L2): every outbound connection except to this machine (127.0.0.1, which
// DynamoDB Local and the in-process servers use) is failed before a packet is sent, whatever a test forgot to inject.
import { installNetworkGuard } from '../../src/local/networkGuard.ts';

installNetworkGuard([
  { host: '127.0.0.1', port: '*' },
  { host: 'localhost', port: '*' },
]);
