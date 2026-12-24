import { Router } from 'express';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.js';
import { validateBody } from '../middleware/validate.js';
import { ConversationModel } from '../models/index.js';
import { runAgentTurn } from '../services/agentService.js';
import { getUserPreferences } from '../services/preferenceService.js';
import { AppError } from '../utils/errors.js';

const chatBodySchema = z.object({
  message: z.string().trim().min(1).max(1000),
  conversationId: z.string().trim().min(1).max(80).optional(),
});

export const chatRouter = Router();

chatRouter.use(requireAuth);

chatRouter.get('/preferences', async (req, res, next) => {
  try {
    const preferences = await getUserPreferences(req.user!.id);
    res.json({ preferences });
  } catch (err) {
    next(err);
  }
});

chatRouter.get('/conversations', async (req, res, next) => {
  try {
    const conversations = await ConversationModel.find({ userId: req.user!.id })
      .sort({ updatedAt: -1 })
      .limit(30)
      .select('conversationId title updatedAt createdAt messages')
      .lean();

    res.json({
      conversations: conversations.map((c) => ({
        conversationId: c.conversationId,
        title: c.title,
        messageCount: c.messages.length,
        updatedAt: c.updatedAt,
        createdAt: c.createdAt,
      })),
    });
  } catch (err) {
    next(err);
  }
});

chatRouter.get('/conversations/:id', async (req, res, next) => {
  try {
    const conversation = await ConversationModel.findOne({
      conversationId: req.params.id,
      userId: req.user!.id,
    }).lean();

    if (!conversation) {
      throw new AppError(404, 'CONVERSATION_NOT_FOUND', 'Conversation not found.');
    }

    res.json({
      conversation: {
        conversationId: conversation.conversationId,
        title: conversation.title,
        messages: conversation.messages,
        updatedAt: conversation.updatedAt,
        createdAt: conversation.createdAt,
      },
    });
  } catch (err) {
    next(err);
  }
});

chatRouter.delete('/conversations/:id', async (req, res, next) => {
  try {
    const deleted = await ConversationModel.findOneAndDelete({
      conversationId: req.params.id,
      userId: req.user!.id,
    });
    if (!deleted) {
      throw new AppError(404, 'CONVERSATION_NOT_FOUND', 'Conversation not found.');
    }
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// G1: SSE streaming chat calling /mcp tools with the authenticated user's bearer token.
chatRouter.post('/', validateBody(chatBodySchema), async (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders?.();

  let closed = false;
  req.on('close', () => {
    closed = true;
  });

  const sendEvent = (event: string, data: unknown) => {
    if (closed || res.writableEnded) return;
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  try {
    await runAgentTurn({
      user: req.user!,
      rawToken: req.rawToken!,
      message: req.body.message,
      conversationId: req.body.conversationId,
      emit: (evt) => {
        sendEvent(evt.type, evt);
      },
    });
  } catch (err) {
    const code = err instanceof AppError ? err.code : 'INTERNAL_ERROR';
    const message =
      err instanceof AppError ? err.message : 'An unexpected error occurred during chat.';
    sendEvent('error', { code, message });
  } finally {
    if (!res.writableEnded) {
      res.end();
    }
  }
});
