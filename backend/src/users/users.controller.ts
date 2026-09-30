import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { z } from 'zod';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { AppConfigService } from '../config/config.service';
import { UsersService } from './users.service';

/** Model ID body schema — plain string validation. */
const PutDefaultModelSchema = z.object({
  modelId: z.string().nullable(),
});

interface DefaultModelDto {
  defaultLlmModelId: string | null;
}

@ApiTags('users')
@UseGuards(JwtAuthGuard)
@Controller('api/users/me/default-model')
export class UsersController {
  constructor(
    private readonly users: UsersService,
    private readonly config: AppConfigService,
  ) {}

  @Get()
  async get(@Req() req: Request): Promise<DefaultModelDto> {
    const session = req.session!;
    const defaultLlmModelId = await this.users.getDefaultModel(session.userId);
    return { defaultLlmModelId };
  }

  @Put()
  async set(
    @Req() req: Request,
    @Body() body: unknown,
  ): Promise<DefaultModelDto> {
    const session = req.session!;
    const { modelId } = PutDefaultModelSchema.parse(body);
    const defaultLlmModelId = await this.users.setDefaultModel(session.userId, modelId);
    return { defaultLlmModelId };
  }
}

/**
 * Multi-model attachment endpoints: the user's selectable set of LLM models.
 */
@ApiTags('users')
@UseGuards(JwtAuthGuard)
@Controller('api/users/me/llm-models')
export class UserLlmModelsController {
  constructor(private readonly users: UsersService) {}

  @Get()
  async list(@Req() req: Request) {
    const session = req.session!;
    return this.users.getLlmModels(session.userId);
  }

  @Delete(':modelId')
  async remove(
    @Req() req: Request,
    @Param('modelId') modelId: string,
  ) {
    const session = req.session!;
    if (!modelId) throw new BadRequestException('modelId is required');
    return this.users.removeLlmModel(session.userId, modelId);
  }
}

export class UserNotificationPreferencesController {}
