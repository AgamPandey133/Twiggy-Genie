import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { Router } from 'express';
import { createTwiggyMcpServer } from '../mcp/createMcpServer.js';
import { requireAuth } from '../middleware/auth.js';

export const mcpRouter = Router();

// Every MCP request must carry a valid per-user Bearer token.
mcpRouter.use(requireAuth);

mcpRouter.post('/', async (req, res) => {
  const mcpServer = createTwiggyMcpServer(req.user!);
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
    enableJsonResponse: true,
  });

  res.on('close', () => {
    void transport.close();
    void mcpServer.close();
  });

  try {
    await mcpServer.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (err) {
    console.error('MCP transport error:', err);
    if (!res.headersSent) {
      res.status(500).json({
        jsonrpc: '2.0',
        error: {
          code: -32603,
          message: 'Internal server error handling MCP request.',
        },
        id: null,
      });
    }
  }
});

const methodNotAllowed = (_req: unknown, res: { status(code: number): { json(body: unknown): void } }) => {
  res.status(405).json({
    jsonrpc: '2.0',
    error: {
      code: -32000,
      message: 'Method not allowed in stateless Streamable HTTP mode. Use POST /mcp.',
    },
    id: null,
  });
};

mcpRouter.get('/', methodNotAllowed);
mcpRouter.delete('/', methodNotAllowed);
