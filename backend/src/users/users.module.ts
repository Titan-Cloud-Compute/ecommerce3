import { Module } from '@nestjs/common';
import { UsersService } from './users.service';
import { UsersRouter } from './users.router';
import {
  UsersController,
  UserLlmModelsController,
} from './users.controller';

@Module({
  controllers: [
    UsersController,
    UserLlmModelsController,
  ],
  providers: [UsersService, UsersRouter],
  exports: [UsersService, UsersRouter],
})
export class UsersModule {}
