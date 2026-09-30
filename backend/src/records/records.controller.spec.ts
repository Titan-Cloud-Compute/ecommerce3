import { BadRequestException, NotFoundException } from '@nestjs/common';
import { RecordsController } from './records.controller';
import type { CreateRecordDto, UpdateRecordDto, AttachFileDto } from './records.service';
import type { Request } from 'express';

const makeReq = (userId = 'user-1') =>
  ({ session: { userId } } as unknown as Request);

const makeRecord = (overrides: Partial<Record<string, unknown>> = {}) => ({
  id: 'rec-1',
  ownerId: 'user-1',
  title: 'Test Record',
  body: null,
  fileKey: null,
  fileName: null,
  contentType: null,
  fileSize: null,
  createdAt: new Date(),
  updatedAt: new Date(),
  ...overrides,
});

describe('RecordsController', () => {
  let controller: RecordsController;
  let fakeRecords: {
    list: jest.Mock;
    get: jest.Mock;
    create: jest.Mock;
    update: jest.Mock;
    remove: jest.Mock;
    attachFile: jest.Mock;
  };
  let fakeMinio: {
    putObject: jest.Mock;
    getSignedUrl: jest.Mock;
  };

  beforeEach(() => {
    fakeRecords = {
      list: jest.fn(),
      get: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      remove: jest.fn(),
      attachFile: jest.fn(),
    };
    fakeMinio = {
      putObject: jest.fn(),
      getSignedUrl: jest.fn(),
    };
    controller = new RecordsController(
      fakeRecords as never,
      fakeMinio as never,
    );
  });

  describe('list()', () => {
    it('returns records scoped to the request owner', async () => {
      const records = [makeRecord()];
      fakeRecords.list.mockResolvedValue(records);
      const result = await controller.list(makeReq('user-1'));
      expect(fakeRecords.list).toHaveBeenCalledWith('user-1');
      expect(result).toBe(records);
    });

    it('does not return records belonging to another user', async () => {
      fakeRecords.list.mockResolvedValue([]);
      const result = await controller.list(makeReq('user-2'));
      expect(fakeRecords.list).toHaveBeenCalledWith('user-2');
      expect(result).toEqual([]);
    });
  });

  describe('create()', () => {
    it('creates a record with title and body', async () => {
      const created = makeRecord({ title: 'New', body: 'Hello' });
      fakeRecords.create.mockResolvedValue(created);
      const result = await controller.create(makeReq(), { title: 'New', body: 'Hello' });
      expect(fakeRecords.create).toHaveBeenCalledWith('user-1', { title: 'New', body: 'Hello' });
      expect(result).toBe(created);
    });

    it('creates a record with title only', async () => {
      const created = makeRecord({ title: 'Minimal' });
      fakeRecords.create.mockResolvedValue(created);
      const result = await controller.create(makeReq(), { title: 'Minimal' });
      expect(fakeRecords.create).toHaveBeenCalledWith('user-1', { title: 'Minimal' });
      expect(result).toBe(created);
    });

    it('rejects missing title with a ZodError', async () => {
      await expect(controller.create(makeReq(), {})).rejects.toThrow();
    });

    it('rejects empty title', async () => {
      await expect(controller.create(makeReq(), { title: '' })).rejects.toThrow();
    });
  });

  describe('getOne()', () => {
    it('returns the record by id scoped to owner', async () => {
      const record = makeRecord();
      fakeRecords.get.mockResolvedValue(record);
      const result = await controller.getOne(makeReq('user-1'), 'rec-1');
      expect(fakeRecords.get).toHaveBeenCalledWith('user-1', 'rec-1');
      expect(result).toBe(record);
    });

    it('surfaces NotFoundException from service', async () => {
      fakeRecords.get.mockRejectedValue(new NotFoundException('not found'));
      await expect(controller.getOne(makeReq(), 'missing')).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('update()', () => {
    it('updates a record with partial data', async () => {
      const updated = makeRecord({ title: 'Updated' });
      fakeRecords.update.mockResolvedValue(updated);
      const result = await controller.update(makeReq(), 'rec-1', { title: 'Updated' });
      expect(fakeRecords.update).toHaveBeenCalledWith('user-1', 'rec-1', { title: 'Updated' });
      expect(result).toBe(updated);
    });
  });

  describe('remove()', () => {
    it('deletes a record', async () => {
      const removed = makeRecord();
      fakeRecords.remove.mockResolvedValue(removed);
      const result = await controller.remove(makeReq(), 'rec-1');
      expect(fakeRecords.remove).toHaveBeenCalledWith('user-1', 'rec-1');
      expect(result).toBe(removed);
    });
  });

  describe('uploadFile()', () => {
    const multerFile = {
      originalname: 'test.pdf',
      buffer: Buffer.from('hello'),
      size: 5,
      mimetype: 'application/pdf',
    } as Express.Multer.File;

    it('uploads file to MinIO and attaches to record', async () => {
      fakeRecords.get.mockResolvedValue(makeRecord());
      fakeMinio.putObject.mockResolvedValue({ etag: 'abc', bucket: 'app-uploads', key: 'records/rec-1/test.pdf' });
      const attached = makeRecord({ fileKey: 'records/rec-1/test.pdf', fileName: 'test.pdf' });
      fakeRecords.attachFile.mockResolvedValue(attached);

      const result = await controller.uploadFile(makeReq(), 'rec-1', multerFile);

      expect(fakeMinio.putObject).toHaveBeenCalledWith(
        'records/rec-1/test.pdf',
        multerFile.buffer,
        5,
        'application/pdf',
      );
      expect(fakeRecords.attachFile).toHaveBeenCalledWith('user-1', 'rec-1', {
        fileKey: 'records/rec-1/test.pdf',
        fileName: 'test.pdf',
        contentType: 'application/pdf',
        fileSize: 5,
      });
      expect(result).toBe(attached);
    });

    it('throws BadRequestException when no file is provided', async () => {
      await expect(
        controller.uploadFile(makeReq(), 'rec-1', undefined as unknown as Express.Multer.File),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('getFileUrl()', () => {
    it('returns signed URL for a record with a file', async () => {
      fakeRecords.get.mockResolvedValue(makeRecord({ fileKey: 'records/rec-1/test.pdf' }));
      fakeMinio.getSignedUrl.mockResolvedValue('https://minio.example.com/signed-url');

      const result = await controller.getFileUrl(makeReq(), 'rec-1');
      expect(fakeMinio.getSignedUrl).toHaveBeenCalledWith('records/rec-1/test.pdf');
      expect(result).toEqual({ url: 'https://minio.example.com/signed-url' });
    });

    it('throws BadRequestException when record has no file', async () => {
      fakeRecords.get.mockResolvedValue(makeRecord({ fileKey: null }));
      await expect(controller.getFileUrl(makeReq(), 'rec-1')).rejects.toBeInstanceOf(BadRequestException);
    });
  });
});
