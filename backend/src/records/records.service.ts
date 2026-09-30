import { Injectable, NotFoundException } from '@nestjs/common';
import { Record } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

export interface CreateRecordDto {
  title: string;
  body?: string;
}

export interface UpdateRecordDto {
  title?: string;
  body?: string;
}

export interface AttachFileDto {
  fileKey: string;
  fileName: string;
  contentType: string;
  fileSize: number;
}

@Injectable()
export class RecordsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(ownerId: string): Promise<Record[]> {
    return this.prisma.record.findMany({
      where: { ownerId },
      orderBy: { createdAt: 'desc' },
    });
  }

  async get(ownerId: string, id: string): Promise<Record> {
    const record = await this.prisma.record.findFirst({
      where: { id, ownerId },
    });
    if (!record) {
      throw new NotFoundException(
        `Record "${id}" not found for this user.`,
      );
    }
    return record;
  }

  async create(ownerId: string, dto: CreateRecordDto): Promise<Record> {
    return this.prisma.record.create({
      data: {
        title: dto.title,
        body: dto.body,
        ownerId,
      },
    });
  }

  async update(
    ownerId: string,
    id: string,
    dto: UpdateRecordDto,
  ): Promise<Record> {
    await this.get(ownerId, id);
    return this.prisma.record.update({
      where: { id },
      data: {
        ...(dto.title !== undefined && { title: dto.title }),
        ...(dto.body !== undefined && { body: dto.body }),
      },
    });
  }

  async remove(ownerId: string, id: string): Promise<Record> {
    await this.get(ownerId, id);
    return this.prisma.record.delete({ where: { id } });
  }

  async attachFile(
    ownerId: string,
    id: string,
    dto: AttachFileDto,
  ): Promise<Record> {
    await this.get(ownerId, id);
    return this.prisma.record.update({
      where: { id },
      data: {
        fileKey: dto.fileKey,
        fileName: dto.fileName,
        contentType: dto.contentType,
        fileSize: dto.fileSize,
      },
    });
  }
}
