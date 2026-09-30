import { ChatController } from './chat.controller';
import { ServiceUnconfiguredError } from '../common/errors/service-unconfigured.error';

describe('ChatController', () => {
  let controller: ChatController;
  let fakeLitellm: { complete: jest.Mock };

  beforeEach(() => {
    fakeLitellm = { complete: jest.fn() };
    controller = new ChatController(fakeLitellm as never);
  });

  describe('chat()', () => {
    it('returns { reply } from LiteLLMService.complete', async () => {
      fakeLitellm.complete.mockResolvedValue('Hello there!');
      const result = await controller.chat({
        messages: [{ role: 'user', content: 'Hi' }],
      });
      expect(result).toEqual({ reply: 'Hello there!' });
      expect(fakeLitellm.complete).toHaveBeenCalledWith({
        messages: [{ role: 'user', content: 'Hi' }],
        model: undefined,
      });
    });

    it('forwards model to LiteLLMService.complete', async () => {
      fakeLitellm.complete.mockResolvedValue('Model response');
      const result = await controller.chat({
        messages: [{ role: 'user', content: 'Ping' }],
        model: 'gpt-4',
      });
      expect(result).toEqual({ reply: 'Model response' });
      expect(fakeLitellm.complete).toHaveBeenCalledWith({
        messages: [{ role: 'user', content: 'Ping' }],
        model: 'gpt-4',
      });
    });

    it('forwards messages with multiple turns', async () => {
      fakeLitellm.complete.mockResolvedValue('Sure!');
      await controller.chat({
        messages: [
          { role: 'system', content: 'You are helpful.' },
          { role: 'user', content: 'Hello' },
          { role: 'assistant', content: 'Hi!' },
          { role: 'user', content: 'Tell me more.' },
        ],
      });
      expect(fakeLitellm.complete).toHaveBeenCalledWith(
        expect.objectContaining({ messages: expect.arrayContaining([expect.objectContaining({ role: 'system' })]) }),
      );
    });

    it('propagates ServiceUnconfiguredError from LiteLLMService', async () => {
      fakeLitellm.complete.mockRejectedValue(
        new ServiceUnconfiguredError('litellm'),
      );
      await expect(
        controller.chat({ messages: [{ role: 'user', content: 'Hi' }] }),
      ).rejects.toBeInstanceOf(ServiceUnconfiguredError);
    });

    it('rejects body with missing messages (ZodError)', async () => {
      await expect(controller.chat({})).rejects.toThrow();
    });

    it('rejects body with empty messages array (ZodError)', async () => {
      await expect(controller.chat({ messages: [] })).rejects.toThrow();
    });

    it('rejects message with empty content (ZodError)', async () => {
      await expect(
        controller.chat({ messages: [{ role: 'user', content: '' }] }),
      ).rejects.toThrow();
    });

    it('rejects message with invalid role (ZodError)', async () => {
      await expect(
        controller.chat({ messages: [{ role: 'bot', content: 'Hi' }] }),
      ).rejects.toThrow();
    });
  });
});
