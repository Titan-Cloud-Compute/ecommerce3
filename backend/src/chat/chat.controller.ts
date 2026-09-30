import { Body, Controller, Post, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { z } from 'zod';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { LiteLLMService } from '../lib/integrations/litellm.service';

const ChatSchema = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(['system', 'user', 'assistant']),
        content: z.string().min(1),
      }),
    )
    .min(1),
  model: z.string().optional(),
});

@ApiTags('chat')
@UseGuards(JwtAuthGuard)
@Controller('api/chat')
export class ChatController {
  constructor(private readonly litellm: LiteLLMService) {}

  @Post()
  async chat(@Body() body: unknown) {
    const { messages, model } = ChatSchema.parse(body);
    const reply = await this.litellm.complete({ messages, model });
    return { reply };
  }
}
