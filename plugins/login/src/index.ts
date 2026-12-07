import { BlatherPlugin } from '../../../plugins/index';
import { loginAgent } from '../../../src/agents/login-agent';
import { loginWorkflow } from '../../../src/workflows/login-flow';

export const loginPlugin: BlatherPlugin = {
  name: '@blather/plugin-login',
  version: '1.0.0',
  description: 'Authentication: sessions, API keys, login flow',
  dependencies: ['@blather/plugin-projects'],
  setup: async () => {},
  agents: {
    loginAgent,
  },
  workflows: {
    loginFlow: loginWorkflow,
  },
};

export default loginPlugin;