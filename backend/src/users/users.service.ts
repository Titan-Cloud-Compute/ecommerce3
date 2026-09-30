import {
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { User, UserLlmModel } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
  ) {}

  async findAll(): Promise<User[]> {
    return this.prisma.user.findMany({
      orderBy: { createdAt: 'desc' },
    });
  }

  async findById(id: string): Promise<User | null> {
    return this.prisma.user.findUnique({
      where: { id },
    });
  }

  /**
   * The caller's persisted default LLM model preference. `null` means the
   * user has not chosen one and the system default applies.
   */
  async getDefaultModel(userId: string): Promise<string | null> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { defaultLlmModelId: true },
    });
    return user?.defaultLlmModelId ?? null;
  }

  /**
   * The caller's *primary* attached LLM model. Falls back to the legacy
   * `defaultLlmModelId` column when no row is flagged primary.
   */
  async getPrimaryModel(userId: string): Promise<string | null> {
    const primary = await this.prisma.userLlmModel.findFirst({
      where: { userId, isPrimary: true },
      select: { modelId: true },
    });
    if (primary) return primary.modelId;
    return this.getDefaultModel(userId);
  }

  /**
   * The set of LLM model ids the caller has attached.
   */
  async getAttachedModelIds(userId: string): Promise<string[]> {
    const rows = await this.prisma.userLlmModel.findMany({
      where: { userId },
      select: { modelId: true },
    });
    return rows.map((r) => r.modelId);
  }

  /**
   * Persist the caller's default LLM model preference.
   */
  async setDefaultModel(
    userId: string,
    modelId: string | null,
  ): Promise<string | null> {
    const user = await this.prisma.user.update({
      where: { id: userId },
      data: { defaultLlmModelId: modelId },
      select: { defaultLlmModelId: true },
    });
    return user.defaultLlmModelId ?? null;
  }

  /**
   * The caller's attached LLM models — the selectable set surfaced in settings
   * and the chat model picker.
   */
  async getLlmModels(userId: string): Promise<UserLlmModel[]> {
    return this.prisma.userLlmModel.findMany({
      where: { userId },
      orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }],
    });
  }

  /**
   * The user's model ENTITLEMENT (token-tier invites).
   */
  async getModelEntitlement(userId: string): Promise<string[]> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { grantedModelIds: true },
    });
    return user?.grantedModelIds ?? [];
  }

  /**
   * Detach `modelId` from the caller's selectable set.
   */
  async removeLlmModel(
    userId: string,
    modelId: string,
  ): Promise<UserLlmModel[]> {
    const row = await this.prisma.userLlmModel.findUnique({
      where: { userId_modelId: { userId, modelId } },
    });
    if (!row) {
      throw new NotFoundException(
        `Model "${modelId}" is not attached to this user.`,
      );
    }

    await this.prisma.userLlmModel.delete({
      where: { userId_modelId: { userId, modelId } },
    });

    if (row.isPrimary) {
      const next = await this.prisma.userLlmModel.findFirst({
        where: { userId },
        orderBy: { createdAt: 'asc' },
      });
      if (next) {
        await this.prisma.userLlmModel.update({
          where: { id: next.id },
          data: { isPrimary: true },
        });
        await this.prisma.user.update({
          where: { id: userId },
          data: { defaultLlmModelId: next.modelId },
        });
      } else {
        await this.prisma.user.update({
          where: { id: userId },
          data: { defaultLlmModelId: null },
        });
      }
    }

    return this.getLlmModels(userId);
  }
}
