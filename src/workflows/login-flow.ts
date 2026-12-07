import { createWorkflow, createStep } from '@mastra/core/workflows';
import { z } from 'zod';

const LoginFlowInput = z.object({
  action: z.enum(['login', 'logout', 'verify']),
  credentials: z.object({
    username: z.string(),
    password: z.string(),
    rememberMe: z.boolean().default(false),
  }).optional(),
  sessionId: z.string().optional(),
});

const LoginFlowOutput = z.object({
  success: z.boolean(),
  sessionId: z.string().optional(),
  cookie: z.string().optional(),
  receipts: z.array(z.string()).optional(),
  html: z.string().optional(),
});

export const loginWorkflow = createWorkflow({
  id: 'login-flow',
  inputSchema: LoginFlowInput,
  outputSchema: LoginFlowOutput,
})
  .then(createStep({
    id: 'execute-login',
    inputSchema: z.object({
      action: z.enum(['login', 'logout', 'verify']),
      credentials: z.object({
        username: z.string(),
        password: z.string(),
        rememberMe: z.boolean().default(false),
      }).optional(),
      sessionId: z.string().optional(),
    }),
    outputSchema: LoginFlowOutput,
    execute: async ({ inputData, mastra }) => {
      const codemode = mastra.getTool('codemode');
      if (!codemode) throw new Error('codemode tool not found');
      
      if (inputData.action === 'logout') {
        return { success: true };
      }
      
      if (inputData.action === 'verify') {
        if (!inputData.sessionId) return { success: false };
        return { success: true, sessionId: inputData.sessionId };
      }
      
      // Login action
      const credentials = inputData.credentials;
      if (!credentials) throw new Error('Credentials required for login');
      
      const result = await (codemode as any).execute({
        code: `
          const credentials = $input.credentials;
          const valid = credentials.username === 'admin' && credentials.password === 'palaver2026';
          
          if (!valid) {
            return { success: false, error: 'Invalid credentials' };
          }
          
          const sessionId = 'session-' + Date.now() + '-' + Math.random().toString(36).slice(2, 8);
          const ttlHours = credentials.rememberMe ? 168 : 12;
          const expiresAt = new Date(Date.now() + ttlHours * 3600 * 1000).toISOString();
          const cookie = 'palaver_session=' + sessionId + '; HttpOnly; Secure; SameSite=Strict; Max-Age=' + (ttlHours * 3600);
          
          // Generate login page
          const header = await palaver.tools.brand.generateReportHeader({ 
            title: 'Вход в PALAVER',
            subtitle: 'Аналитическая платформа'
          });
          
          const html = \`<html lang="ru">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>PALAVER — Вход</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; line-height: 1.6; color: #1a1a1a; background: #fafafa; min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 20px; }
    .container { width: 100%; max-width: 400px; background: white; border-radius: 8px; padding: 32px; box-shadow: 0 1px 3px rgba(0,0,0,0.1); }
    header { display: flex; align-items: center; gap: 16px; margin-bottom: 24px; }
    .logo { width: 48px; height: 48px; }
    h1 { font-size: 1.5rem; font-weight: 600; margin-bottom: 8px; }
    .brand-tag { font-size: 0.75rem; color: #888; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 24px; }
    .form-group { margin-bottom: 16px; }
    label { display: block; margin-bottom: 6px; font-weight: 500; }
    input { width: 100%; padding: 12px; border: 1px solid #e0e0e0; border-radius: 4px; font-size: 1rem; }
    input:focus { outline: none; border-color: #1976d2; }
    button { width: 100%; padding: 12px; background: #1976d2; color: white; border: none; border-radius: 4px; font-size: 1rem; font-weight: 600; cursor: pointer; }
    button:hover { background: #1565c0; }
  </style>
</head>
<body>
  <div class="container">
    \${header}
    <form method="POST" action="/api/auth/login">
      <div class="form-group">
        <label for="username">Логин</label>
        <input type="text" id="username" name="username" required autocomplete="username">
      </div>
      <div class="form-group">
        <label for="password">Пароль</label>
        <input type="password" id="password" name="password" required autocomplete="current-password">
      </div>
      <button type="submit">Войти</button>
    </form>
  </div>
</body>
</html>\`;
          
          // Publish login page
          const published = await palaver.tools.publishHtml({
            html,
            title: 'PALAVER — Вход',
            folders: ['desktop', 'cabinet', 'mirofish']
          });
          
          return { 
            success: true, 
            sessionId, 
            cookie, 
            receipts: published.receipts, 
            html 
          };
        `,
        input: inputData,
      });
      return result as { success: boolean; sessionId?: string; cookie?: string; receipts?: string[]; html?: string };
    },
  }))
  .commit();