import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Req,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { z } from 'zod';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { MinioService } from '../lib/integrations/minio.service';
import { RecordsService } from './records.service';

const CreateRecordSchema = z.object({
  title: z.string().min(1, 'title is required'),
  body: z.string().optional(),
});

const UpdateRecordSchema = z.object({
  title: z.string().min(1).optional(),
  body: z.string().optional(),
});

@ApiTags('records')
@UseGuards(JwtAuthGuard)
@Controller('api/records')
export class RecordsController {
  constructor(
    private readonly records: RecordsService,
    private readonly minio: MinioService,
  ) {}

  @Get()
  async list(@Req() req: Request) {
    const ownerId = req.session!.userId;
    return this.records.list(ownerId);
  }

  @Post()
  async create(@Req() req: Request, @Body() body: unknown) {
    const ownerId = req.session!.userId;
    const dto = CreateRecordSchema.parse(body);
    return this.records.create(ownerId, dto);
  }

  @Get(':id')
  async getOne(@Req() req: Request, @Param('id') id: string) {
    const ownerId = req.session!.userId;
    return this.records.get(ownerId, id);
  }

  @Patch(':id')
  async update(
    @Req() req: Request,
    @Param('id') id: string,
    @Body() body: unknown,
  ) {
    const ownerId = req.session!.userId;
    const dto = UpdateRecordSchema.parse(body);
    return this.records.update(ownerId, id, dto);
  }

  @Delete(':id')
  async remove(@Req() req: Request, @Param('id') id: string) {
    const ownerId = req.session!.userId;
    return this.records.remove(ownerId, id);
  }

  @Post(':id/file')
  @UseInterceptors(FileInterceptor('file'))
  async uploadFile(
    @Req() req: Request,
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File,
  ) {
    if (!file) {
      throw new BadRequestException('file is required; send as multipart/form-data with field name "file"');
    }
    const ownerId = req.session!.userId;
    const fileKey = `records/${id}/${file.originalname}`;
    await this.minio.putObject(fileKey, file.buffer, file.size, file.mimetype);
    return this.records.attachFile(ownerId, id, {
      fileKey,
      fileName: file.originalname,
      contentType: file.mimetype,
      fileSize: file.size,
    });
  }

  @Get(':id/file-url')
  async getFileUrl(@Req() req: Request, @Param('id') id: string) {
    const ownerId = req.session!.userId;
    const record = await this.records.get(ownerId, id);
    if (!record.fileKey) {
      throw new BadRequestException(`Record "${id}" has no file attached.`);
    }
    const url = await this.minio.getSignedUrl(record.fileKey);
    return { url };
  }
}
