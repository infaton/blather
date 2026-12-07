import { FastMCP } from '@prefecthq/fastmcp-ts/server';
import { z } from 'zod';
import { readFileSync, existsSync } from 'fs';
import { join } from 'path';
import { loadConfig } from '../../config';

const PROJECT_ROOT = loadConfig().paths.projectRoot;

export const brandMcpServer = new FastMCP({
  name: 'blather-brand',
  version: '1.0.0',
});

brandMcpServer.tool(
  {
    name: 'get-logo',
    description: 'Get BLATHER logo as base64',
    input: z.object({
      variant: z.enum(['main', 'white', 'dark', 'small']).default('main'),
    }),
  },
  async (args: any) => {
    const logoPath = join(PROJECT_ROOT, 'assets/brand', `blather-logo-${args.variant}.jpg`);
    if (existsSync(logoPath)) {
      return { 
        base64: readFileSync(logoPath).toString('base64'),
        mimeType: 'image/jpeg',
        variant: args.variant,
      };
    }
    // Fallback to main logo
    const mainPath = join(PROJECT_ROOT, 'assets/brand', 'blather-logo-main.jpg');
    if (existsSync(mainPath)) {
      return { 
        base64: readFileSync(mainPath).toString('base64'),
        mimeType: 'image/jpeg',
        variant: 'main',
      };
    }
    throw new Error('No logo found');
  }
);

brandMcpServer.tool(
  {
    name: 'get-brand-config',
    description: 'Get BLATHER brand configuration (colors, fonts, styles)',
    input: z.object({}),
  },
  async () => {
    return {
      colors: {
        primary: '#1976d2',
        primaryDark: '#1565c0',
        primaryLight: '#42a5f5',
        secondary: '#00bcd4',
        background: '#fafafa',
        surface: '#ffffff',
        text: '#1a1a1a',
        textSecondary: '#666666',
        border: '#e0e0e0',
        success: '#388e3c',
        warning: '#f57c00',
        error: '#d32f2f',
      },
      fonts: {
        heading: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
        body: '-apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
        mono: 'monospace',
      },
      logo: {
        main: 'blather-logo-main.jpg',
        white: 'blather-logo-white.jpg',
        dark: 'blather-logo-dark.jpg',
        small: 'blather-logo-small.jpg',
      },
      tagline: 'Аналитика',
      componentStyles: {
        card: { background: '#ffffff', borderRadius: '8px', boxShadow: '0 1px 3px rgba(0,0,0,0.1)' },
        button: { primary: '#1976d2', hover: '#1565c0', text: '#ffffff', borderRadius: '4px' },
        input: { border: '#e0e0e0', focus: '#1976d2', background: '#ffffff' },
        table: { header: '#f5f5f5', rowHover: '#fafafa', border: '#eeeeee' },
        status: {
          готово: { background: '#e8f5e9', color: '#388e3c' },
          в_работе: { background: '#fff3e0', color: '#f57c00' },
          в_плане: { background: '#e3f2fd', color: '#1976d2' },
          отложена: { background: '#f5f5f5', color: '#757575' },
        },
      },
    };
  }
);

brandMcpServer.tool(
  {
    name: 'generate-report-header',
    description: 'Generate standard report header with logo and brand tagline',
    input: z.object({
      title: z.string(),
      subtitle: z.string().optional(),
    }),
  },
  async (args: any) => {
    const logoPath = join(PROJECT_ROOT, 'assets/brand', 'blather-logo-main.jpg');
    const logoBase64 = existsSync(logoPath) ? readFileSync(logoPath).toString('base64') : '';
    
    return `
<header style="display: flex; align-items: center; gap: 16px; margin-bottom: 24px; padding-bottom: 16px; border-bottom: 1px solid #e0e0e0;">
  ${logoBase64 ? `<img src="data:image/jpg;base64,${logoBase64}" alt="BLATHER" style="width: 48px; height: 48px;">` : ''}
  <div>
    <h1 style="font-size: 1.5rem; font-weight: 600; margin: 0;">BLATHER — ${args.title}</h1>
    ${args.subtitle ? `<div style="color: #666; font-size: 0.875rem; margin-top: 4px;">${args.subtitle}</div>` : ''}
    <div style="font-size: 0.75rem; color: #888; text-transform: uppercase; letter-spacing: 0.5px; margin-top: 4px;">Аналитика</div>
  </div>
</header>
    `.trim();
  }
);

brandMcpServer.resource(
  {
    uri: 'blather://brand/logo',
    name: 'BLATHER Logo',
    mimeType: 'image/jpeg',
  },
  async () => {
    const logoPath = join(PROJECT_ROOT, 'assets/brand', 'blather-logo-main.jpg');
    if (existsSync(logoPath)) {
      return { 
        contents: [{ 
          uri: 'blather://brand/logo', 
          blob: readFileSync(logoPath).toString('base64'),
          mimeType: 'image/jpeg',
        }] 
      };
    }
    return { contents: [] };
  }
);